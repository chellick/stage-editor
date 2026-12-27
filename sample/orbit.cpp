// Orthographic ray tracer for the self-contained Stage demo. No external textures.
// Usage: orbit [frame_count] [width] [first_frame] | ffmpeg -f rawvideo -pix_fmt rgb24 ...
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <thread>
#include <vector>
using namespace std;
constexpr float tau=6.28318530718f;
struct V {
  float x,y,z;
  V operator*(float s)const{return {x*s,y*s,z*s};}
  V operator+(V a)const{return {x+a.x,y+a.y,z+a.z};}
  V operator-(V a)const{return {x-a.x,y-a.y,z-a.z};}
  float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
  float abs2()const{return dot(*this);}
  V normalized()const{return (*this)*(1/sqrtf(abs2()+1e-10f));}
};
float clip(float x){return clamp(x,0.f,1.f);}
template<class T>T mix(T a,T b,float s){return a+(b-a)*s;}
float ss(float a,float b,float x){float t=clip((x-a)/(b-a));return t*t*(3-2*t);}
uint32_t rand32(uint32_t n){
  n^=n>>16; n*=0x7feb352dU;n^=n>>15;n*=0x846ca68bU;n^=n>>16;return n;
}
float rnd(int a,int b){return rand32(uint32_t(a)*0x312c3559U+uint32_t(b)*0x428a2f99U)*(1.f/4294967296.f);}
float noise(float x,float y) {
  int i=floorf(x),j=floorf(y);float u=ss(0,1,x-i),v=ss(0,1,y-j);
  return mix(mix(rnd(i,j),rnd(i+1,j),u),mix(rnd(i,j+1),rnd(i+1,j+1),u),v);
}
float turbulence(float x,float y,int depth=6) {
  float sum=0,amp=.53f;
  for(int j=0;j<depth;j++){
    sum+=amp*noise(x,y);
    float tx=1.61f*x+1.23f*y;
    y=-1.23f*x+1.61f*y+12.3f;x=tx+8.9f;
    amp*=.49f;
  }
  return sum;
}
const V umbra{8,8,17},ice{242,237,221};
const V sun=V{-.83f,-.79f,.24f}.normalized();
constexpr float roll=-.377f,tilt=.241f;
const V U{cosf(roll),sinf(roll),0}, N{-sinf(roll)*cosf(tilt),cosf(roll)*cosf(tilt),sinf(tilt)};
const V W{-sinf(roll)*sinf(tilt),cosf(roll)*sinf(tilt),-cosf(tilt)};
constexpr int tiles=2048,lines=2048,strip=8192;
vector<V> albedo(tiles*lines);
struct Dust {float opacity; V pigment;};
array<Dust,strip> rings;
template<class F> void parallel(int height,F f){
  array<thread,5> pool;
  for(int k=0;k<int(pool.size());k++)pool[k]=thread([&,k]{for(int j=k;j<height;j+=int(pool.size()))f(j);});
  for(auto& t:pool)t.join();
}
V gas(float u,float v){
  // A turbulent jet stream, with periodic longitude, so the loop has no seam.
  float a=cosf(u*tau),b=sinf(u*tau);
  float shear=.027f*sinf(v*56)+.016f*sinf(v*23);
  float x=a*3.13f+v*5,y=b*3.13f+v*24;
  float vortex=turbulence(x,y)-.5f;
  float fine=turbulence(a*6+v*34+shear,b*6+v*63+vortex*1.6f)-.5f;
  float t=v+vortex*.024f+fine*.006f;
  float bands=noise(117.3f,t*43)*.49f+noise(17,t*118)*.26f+noise(219,t*720)*.13f+noise(16,t*1833)*.07f+.05f;
  float ink=clip(bands+vortex*.2f+fine*.45f);
  V base=mix(V{41,47,105},V{170,184,235},ss(.2f,.68f,ink));
  base=mix(base,ice,ss(.64f,.89f,ink));
  float rust=ss(.43f,.68f,noise(12.32f,t*15))*ss(.45f,.68f,bands+fine*.4f);
  base=mix(base,mix(V{190,99,75},V{255,208,163},ink),rust);
  return base*(.9f+.25f*fine);
}
void init() {
  parallel(lines,[](int j){
    for(int i=0;i<tiles;i++)albedo[i+j*tiles]=gas(float(i)/tiles,float(j)/lines);
  });
  for(int i=0;i<strip;i++){
    float r=2.3f*i/(strip-1);
    float a=ss(1.116f,1.31f,r)*ss(1.98f,1.973f,r);
    a*=mix(.47f,.93f,ss(1.27f,1.272f,r))*mix(1.f,.72f,ss(1.71f,1.72f,r));
    a*=1-.96f*ss(1.644f,1.651f,r)*ss(1.713f,1.704f,r);
    a*=1-.85f*ss(1.419f,1.421f,r)*ss(1.436f,1.434f,r);
    a*=1-.9f*ss(1.87f,1.872f,r)*ss(1.899f,1.896f,r);
    a*=.38f+.25f*noise(101,r*420)+.29f*noise(3,r*77)+.25f*noise(19,r*2214);
    if(fabs(r-2.025f)<.002f||fabs(r-2.075f)<.0017f||fabs(r-1.11f)<.002f)a=.4f;
    V tint=mix(V{119,121,160},V{252,203,163},ss(1.33f,1.59f,r)*ss(1.93f,1.6f,r));
    rings[i]={a,tint};
  }
}
V sample(float u,float v){
  float fx=(u-floorf(u))*tiles,fy=clip(v)*(lines-1.001f);
  int x=int(fx),nx=(x+1)%tiles,y=int(fy)*tiles;
  return mix(mix(albedo[y+x],albedo[y+nx],fx-x),mix(albedo[y+x+tiles],albedo[y+nx+tiles],fx-x),fy-int(fy));
}
Dust dust(float r) {
  if(r<1.09f||r>2.09f)return {};
  return rings[int((strip-1)*r/2.3f)];
}
struct Body{V center;float radius;};
array<Body,2> moons;
V background(float x,float y,float s){
  V col=mix(umbra,V{21,22,44},clip(y/950));
  float g=max(0.f,s-1);
  col=col+V{10,16,45}*expf(-g*2.8f);
  for(int k=0;k<2;k++){
    const int size=k?107:39;
    int i=floorf(x/size),j=floorf(y/size);
    float r=rnd(13*i+293,11*j-876);
    if(r<(k?.76f:.82f))continue;
    float dx=x-(i+.1f+.8f*rnd(i,j))*size,dy=y-(j+.1f+.8f*rnd(i+5,j+17))*size;
    float d=dx*dx+dy*dy;
    if(d>75)continue;
    col=col+V{183,193,221}*((.20f+.70f*rnd(i,j+8))*(expf(-d*(k?.5f:1.28f))+.11f*expf(-.097f*d)));
  }
  return col;
}
float planetShadow(V p){
  float q=min(0.f,p.dot(sun));
  return ss(.98f,1.04f,p.abs2()-q*q);
}
V scene(float x,float y,float time) {
  V p{(x-1415)/409,(y-530)/409,0};
  float sq=p.abs2();
  float z=-20;
  V c;
  if(sq<=1){
    z=p.z=sqrtf(1-sq);
    float light=p.dot(sun);
    float u=atan2f(p.dot(U),p.dot(W))*(4/tau)+time;
    float v=.5f+.5f*p.dot(N);
    V tex=sample(u,v);
    float illum=.042f+1.12f*powf(clip(light),.68f);
    float h=-p.dot(N)/sun.dot(N);
    if(h>0){
      float dist=sqrtf((p+sun*h).abs2());
      if(dist<2.1f){
        float penumbra=(dust(dist).opacity+dust(dist+.009f).opacity+dust(dist-.009f).opacity)/3;
        illum*=1-.8f*penumbra;
      }
    }
    for(const Body &m:moons){
      V d=m.center-p;float depth=d.dot(sun);
      if(depth>0)illum*=.3f+.7f*ss(m.radius-.009f,m.radius+.009f,sqrtf(max(0.f,d.abs2()-depth*depth)));
    }
    float fresnel=powf(1-z,3.8f);
    c=tex*illum+V{7,9,24}*(1-clip(light))+V{75,90,120}*fresnel*(.3f+.7f*ss(-.3f,.6f,light));
    c=c+V{18,22,44}*(.4f*expf(-fabsf(p.dot(N))*4));
  } else c=background(x,y,sqrtf(sq));
  float ringZ=-(p.x*N.x+p.y*N.y)/N.z;
  if(ringZ>z&&fabsf(ringZ)<2.1f){
    V q{p.x,p.y,ringZ};
    float radius=sqrtf(q.abs2());
    auto material=dust(radius);
    if(material.opacity>0){
      float shine=(.21f+.79f*planetShadow(q))*(.86f+.12f*q.z);
      c=mix(c,material.pigment*shine,material.opacity);
    }
  }
  for(const Body &m:moons){
    float dx=p.x-m.center.x,dy=p.y-m.center.y;
    float dz=m.radius*m.radius-dx*dx-dy*dy;
    if(dz<0)continue;
    float front=m.center.z+sqrtf(dz);
    if(front<=z||(front<ringZ&&ringZ<2.1f&&dust(sqrtf(sq+ringZ*ringZ)).opacity>.35f))continue;
    z=front;
    V n=V{dx,dy,sqrtf(dz)}*(1/m.radius);
    float light=.08f+1.02f*powf(clip(n.dot(sun)),.55f)*planetShadow(m.center);
    float value=.73f+.42f*turbulence(n.x*8+n.z*3,n.y*8);
    c=V{225,207,191}*(light*value)+V{9,10,20};
  }
  float vignette=1-.19f*clip((x-960)*(x-960)/1100000+(y-540)*(y-540)/620000);
  return c*vignette;
}
int main(int argc,char **argv){
  const int count=argc>1?atoi(argv[1]):240;
  const int width=argc>2?atoi(argv[2]):1920,height=width*9/16;
  const int start=argc>3?atoi(argv[3]):0;
  vector<unsigned char> frame(width*height*3);
  init();
  for(int k=start;k<start+count;k++){
    float time=float(k)/240;
    float f=tau*time;
    moons[0]={(U*cosf(f+2.35f)+W*sinf(f+2.35f))*2.176f+N*(.04f*cosf(f+2.35f)),.074f};
    moons[1]={(U*cosf(2*f-1.06f)+W*sinf(2*f-1.06f))*1.371f-N*(.096f*cosf(2*f-1.06f)),.034f};
    parallel(height,[&](int j){
      for(int i=0;i<width;i++){
        float x=(i+.5f)*(1920.f/width),y=(j+.5f)*(1920.f/width);
        V c=scene(x,y,time);
        // Supersample narrow rings and silhouettes.
        float dx=(x-1415)/409,dy=(y-530)/409;
        float sim=dx*dx+dy*dy;
        float z=-(dx*N.x+dy*N.y)/N.z;
        if((sim+z*z<4.4f&&sim+z*z>1.12f)||fabs(sim-1.f)<.012f){
          float r=550.f/width;
          c=(scene(x-r,y-r,time)+scene(x+r,y-r,time)+scene(x-r,y+r,time)+scene(x+r,y+r,time))*.25f;
        }
        float grain=(rnd(i,j)-.5f)*3.2f;
        int n=(j*width+i)*3;
        for(float v:{c.x,c.y,c.z})frame[n++]=static_cast<unsigned char>(clamp(v+.5f+grain,0.f,255.f));
      }
    });
    if(fwrite(frame.data(),1,frame.size(),stdout)!=frame.size())return 2;
    if(k%30==0)fprintf(stderr,"render %d\n",k);
  }
  return 0;
}
