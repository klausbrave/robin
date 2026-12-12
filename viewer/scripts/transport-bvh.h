#pragma once
// Shared triangle tree, two-sided geometry and cosine sampler for the
// local feather and world-space woodland integrators. Units set by caller.
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <vector>
#ifdef __CUDACC__
#include <cuda_runtime.h>
#define HD __host__ __device__
#define GPU(op) do{auto r=(op);if(r!=cudaSuccess)throw std::runtime_error(cudaGetErrorString(r));}while(false)
#else
#define HD
#endif

using std::vector;
struct P{float x,y,z;};
HD P operator+(P a,P b){return {a.x+b.x,a.y+b.y,a.z+b.z};}
HD P operator-(P a,P b){return {a.x-b.x,a.y-b.y,a.z-b.z};}
HD P operator*(P a,float w){return {a.x*w,a.y*w,a.z*w};}
HD P cross(P a,P b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
HD float dot(P a,P b){return a.x*b.x+a.y*b.y+a.z*b.z;}
HD P lo(P a,P b){return {fminf(a.x,b.x),fminf(a.y,b.y),fminf(a.z,b.z)};}
HD P hi(P a,P b){return {fmaxf(a.x,b.x),fmaxf(a.y,b.y),fmaxf(a.z,b.z)};}
float at(P a,int i){return i==0?a.x:i==1?a.y:a.z;}

struct Site {P p,n; float own,medium;};
struct alignas(16) Triangle {P p;int own; P a;float t;P b;float dt;P n;float du;};
struct Box {
  P min={1e8f,1e8f,1e8f},max={-1e8f,-1e8f,-1e8f};
  void grow(P p){min=lo(min,p);max=hi(max,p);}
  void merge(Box b){grow(b.min);grow(b.max);}
  float area()const{P d=max-min;return d.x*d.y+d.y*d.z+d.z*d.x;}
};
struct alignas(16) Node {P min; int skip; P max; int begin;};
struct Piece {Box bounds;P center;uint32_t id;};
struct BVH {
  vector<Node> nodes;
  vector<Piece> pieces;
  vector<Triangle> source,faces;
  int build(int first,int last){
    Box volume,centres;
    for(int i=first;i<last;i++){volume.merge(pieces[i].bounds);centres.grow(pieces[i].center);}
    int id=int(nodes.size());
    P slack{.00002f,.00002f,.00002f};
    nodes.push_back({volume.min-slack,0,volume.max+slack,0});
    if(last-first<=5){
      nodes[id].begin=int(faces.size());nodes[id].skip=first-last;
      for(int j=first;j<last;j++)faces.push_back(source[pieces[j].id]);
    }else{
      constexpr int B=10;
      float cost=1e30f,cut=0;
      int axis=-1;
      for(int k=0;k<3;k++){
        float offset=at(centres.min,k),span=at(centres.max,k)-offset;
        if(span<.00001f)continue;
        int counts[B]={};Box bins[B];
        for(int i=first;i<last;i++){
          int bin=std::clamp(int((at(pieces[i].center,k)-offset)*(B/span)),0,B-1);
          counts[bin]++;bins[bin].merge(pieces[i].bounds);
        }
        float right[B];Box rightBox,leftBox;
        int nr=0,nl=0;
        for(int i=B-1;i>0;i--){
          if(counts[i])rightBox.merge(bins[i]);
          nr+=counts[i];right[i]=nr?nr*rightBox.area():1e30f;
        }
        for(int i=1;i<B;i++){
          if(counts[i-1])leftBox.merge(bins[i-1]);
          nl+=counts[i-1];
          if(!nl||nl==last-first)continue;
          float c=right[i]+nl*leftBox.area();
          if(c<cost){cost=c;cut=offset+span*float(i)/B;axis=k;}
        }
      }
      int mid=axis<0?first:int(std::partition(pieces.begin()+first,pieces.begin()+last,
        [&](const Piece& p){return at(p.center,axis)<cut;})-pieces.begin());
      if(mid<=first||mid>=last)mid=(first+last)/2;
      build(first,mid);build(mid,last);
      nodes[id].skip=int(nodes.size());
    }
    return id;
  }
  BVH(const vector<Site>& p,const vector<uint32_t>& indices){
    const size_t tris=indices.size()/3;
    source.reserve(tris);faces.reserve(tris);pieces.reserve(tris);nodes.reserve(tris);
    for(size_t i=0;i<tris;i++){
      const Site &a=p[indices[3*i]],&b=p[indices[3*i+1]],&c=p[indices[3*i+2]];
      P x=b.p-a.p,y=c.p-a.p,n=cross(x,y);
      if(dot(n,n)<1.e-15f)continue;
      Box bounds;bounds.grow(a.p);bounds.grow(b.p);bounds.grow(c.p);
      pieces.push_back({bounds,(a.p+b.p+c.p)*(1.f/3),uint32_t(source.size())});
      source.push_back({a.p,int(a.own),x,a.medium,y,b.medium-a.medium,n,c.medium-a.medium});
    }
    build(0,int(pieces.size()));vector<Triangle>().swap(source);vector<Piece>().swap(pieces);
  }
};
HD unsigned mixBits(uint32_t x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;return x^(x>>16);}
HD float radical(unsigned i){
#ifdef __CUDA_ARCH__
  const unsigned rev=__brev(i);
#else
  unsigned rev=0;
  for(int b=0;b<32;b++){rev=(rev<<1)|(i&1);i>>=1;}
#endif
  return float(rev>>8)*5.9604644775390625e-8f;
}
HD P sampleRay(int i,int spp,P n,unsigned seed){
  // A scrambled Hammersley disk projected onto the local hemisphere.
  const float rho2=(i+.5f)/spp,phi=6.28318530718f*radical(unsigned(i)^seed);
  const float x=cosf(phi)*sqrtf(rho2),y=sinf(phi)*sqrtf(rho2),z=sqrtf(1-rho2);
  const float sign=copysignf(1.f,n.z),a=-1.f/(sign+n.z),b=n.x*n.y*a;
  return {(1+sign*n.x*n.x*a)*x+sign*b*y+n.x*z,
           b*x+(sign+n.y*n.y*a)*y+n.y*z,
           -sign*n.x*x-n.y*y+n.z*z};
}
