'use strict'
// A local, stateless compiler. Only source text crosses this boundary.
// The result is never evaluated by the worker. The host still runs it in QuickJS.
importScripts('./typescript.js')
self.onmessage = ({ data: code }) => {
  try {
    if (typeof code !== 'string' || code.length > 1000000) throw Error('Input too large')
    const result = ts.transpileModule(code, {
      fileName:'code.ts',
      reportDiagnostics:true,
      compilerOptions:{
        module:ts.ModuleKind.ESNext, target:ts.ScriptTarget.ES2020,
        newLine:ts.NewLineKind.LineFeed, removeComments:false, inlineSourceMap:false
      }
    })
    const errors = result.diagnostics?.filter(item=>item.category===ts.DiagnosticCategory.Error)
    if (errors?.length) {
      const error = errors.slice(0,5).map(item=>{
        const position = item.file?.getLineAndCharacterOfPosition(item.start??0)
        const location = position ? 'code.ts:'+(position.line+1)+':'+(position.character+1)+' · ' : ''
        return location+'TS'+item.code+' '+ts.flattenDiagnosticMessageText(item.messageText,' ')
      }).join('\n')
      self.postMessage({error})
      return
    }
    const script = ts.createSourceFile('code.js',result.outputText,ts.ScriptTarget.ES2020,true,ts.ScriptKind.JS)
    let js = '', start = 0
    for (const statement of script.statements) {
      if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier &&
          statement.exportClause && ts.isNamedExports(statement.exportClause) && !statement.exportClause.elements.length) {
        // Type-only imports can generate an empty module marker.
        js += result.outputText.slice(start,statement.getStart(script))
        start = statement.end
        continue
      }
      if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) || ts.isExportAssignment(statement) ||
          statement.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)) {
        self.postMessage({modules:true})
        return
      }
    }
    self.postMessage({js:js+result.outputText.slice(start)})
  } catch (e) {
    self.postMessage({error:String(e?.message??e).slice(0,1500)})
  }
}
