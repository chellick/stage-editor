// A single request runs in a separate process. Only the prompt arrives on stdin.
// The model cannot select files, run tools, or issue commands to the editor.
#include <llama.h>
#include <algorithm>
#include <array>
#include <clocale>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <iterator>
#include <memory>
#include <string>
#include <vector>

using namespace std;

static string deckGrammar(int count, bool notes) {
    string grammar = count > 1 ? "root ::= cover" : "root ::= slide";
    for (int i = 1; i < count; ++i) grammar += " \"\\n\\n\" slide";
    grammar += R"(
cover ::= "# " title "\n- " point note
slide ::= "# " title "\n- " point "\n- " point ("\n- " point)? note
word ::= [^#*>\x00-\x20]{1,34}
title ::= word (" " word){1,8}
point ::= word (" " word){1,15}
)";
    grammar += notes ? "note ::= \"\\n> \" word (\" \" word){2,38}\n" : "note ::= \"\"\n";
    return grammar;
}

static int respond(int argc, char **argv) {
    if (argc != 6) return 2;
    const int count = atoi(argv[2]);
    const bool notes = string(argv[3]) == "notes";
    const bool cpu = string(argv[4]) == "cpu";
    const auto seed = static_cast<uint32_t>(strtoul(argv[5], nullptr, 10));
    if (count < 0 || count > 12) return 2;
    const string prompt((istreambuf_iterator<char>(cin)), istreambuf_iterator<char>());
    if (prompt.empty() || prompt.size() > 98304) return 3;
    auto modelParams = llama_model_default_params();
    modelParams.n_gpu_layers = cpu ? 0 : 99;
    ggml_backend_dev_t cpuOnly[] = {nullptr};
    if (cpu) modelParams.devices = cpuOnly;
    unique_ptr<llama_model, decltype(&llama_model_free)> model(
        llama_model_load_from_file(argv[1], modelParams), llama_model_free);
    if (!model) return 4;
    const auto *vocab = llama_model_get_vocab(model.get());
    const int size = -llama_tokenize(vocab, prompt.data(), prompt.size(), nullptr, 0, true, true);
    if (size <= 0 || size > 12000) return 3;
    vector<llama_token> input(size);
    if (llama_tokenize(vocab, prompt.data(), prompt.size(), input.data(), size, true, true) != size) return 3;
    const int limit = count ? 160 + count * (notes ? 330 : 228) : 2048;
    auto params = llama_context_default_params();
    params.n_ctx = max(2048, size + limit + 16);
    params.n_batch = 512;
    params.n_ubatch = 512;
    params.n_threads = cpu ? 4 : 2;
    params.n_threads_batch = 4;
    if (cpu) params.op_offload = params.offload_kqv = false;
    unique_ptr<llama_context, decltype(&llama_free)> ctx(llama_init_from_model(model.get(), params), llama_free);
    if (!ctx) return 5;
    unique_ptr<llama_sampler, decltype(&llama_sampler_free)> sampler(
        llama_sampler_chain_init(llama_sampler_chain_default_params()), llama_sampler_free);
    if (count) {
        const string grammar = deckGrammar(count, notes);
        auto *rule = llama_sampler_init_grammar(vocab, grammar.c_str(), "root");
        if (!rule) return 6;
        llama_sampler_chain_add(sampler.get(), rule);
    }
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 96, 1.055f, 0.02f, 0.0f));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_k(32));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_p(0.9f, 1));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_temp(0.37f));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_dist(seed));
    unique_ptr<llama_batch_ext, decltype(&llama_batch_ext_free)> batch(llama_batch_ext_init(ctx.get()), llama_batch_ext_free);
    if (!batch) return 5;
    int pos = 0;
    const auto feed = [&](const llama_token *tokens, int length, bool last) {
        llama_batch_ext_clear(batch.get());
        for (int i = 0; i < length; ++i) {
            const int slot = llama_batch_ext_add_token(batch.get(), 0, tokens[i]);
            if (slot < 0) return false;
            const llama_pos index = pos++;
            if (!llama_batch_ext_set_pos(batch.get(), slot, &index)) return false;
        }
        if (last) llama_batch_ext_set_output_logits(batch.get(), length-1, true);
        return llama_process(ctx.get(), LLAMA_PROCESS_TYPE_DECODE, batch.get()) == 0;
    };
    for (int i = 0; i < size; i += 512) {
        if (!feed(input.data()+i, min(512, size-i), i+512 >= size)) return 7;
    }
    for (int i = 0; i < limit; ++i) {
        const auto token = llama_sampler_sample(sampler.get(), ctx.get(), -1);
        if (llama_vocab_is_eog(vocab, token)) return 0;
        array<char, 8192> bytes;
        const int chars = llama_token_to_piece(vocab, token, bytes.data(), bytes.size(), 0, false);
        if (chars < 0) return 8;
        cout.write(bytes.data(), chars).flush();
        if (!cout.good()) return 9;
        if (!feed(&token, 1, true)) return 7;
    }
    return 10;
}
int main(int argc, char **argv) {
    setlocale(LC_NUMERIC, "C");
    llama_log_set([](enum ggml_log_level level, const char *text, void *) {
        if (level == GGML_LOG_LEVEL_ERROR) fputs(text, stderr);
    }, nullptr);
    llama_backend_init();
    const int result = respond(argc, argv);
    llama_backend_free();
    return result;
}
