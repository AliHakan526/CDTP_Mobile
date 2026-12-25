#include "DengeFlow.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

namespace {
using std::vector;
struct Pt {
  double x=0,y=0;
  Pt operator+(Pt q) const { return {x+q.x,y+q.y}; }
  Pt operator-(Pt q) const { return {x-q.x,y-q.y}; }
  Pt operator*(double s) const { return {x*s,y*s}; }
  double length() const { return std::hypot(x,y); }
};
struct Image {
  int w=0,h=0;
  vector<float> pixels;
  void resize(int width,int height) {
    w=width; h=height; pixels.resize(w*h);
  }
  float at(int x,int y) const {return pixels[y*w+x];}
  bool safe(Pt p) const {return p.x>=5 && p.y>=5 && p.x<w-6 && p.y<h-6;}
  double interp(Pt p) const {
    int x=int(p.x),y=int(p.y);
    double a=p.x-x,b=p.y-y;
    return (1-b)*((1-a)*at(x,y)+a*at(x+1,y))+b*((1-a)*at(x,y+1)+a*at(x+1,y+1));
  }
};
using Pyramid=std::array<Image,3>;
double median(vector<double> &v) {
  auto middle=v.begin()+v.size()/2;
  std::nth_element(v.begin(),middle,v.end());
  return *middle;
}
// Iterative Lucas-Kanade at three scales. Reject ill-conditioned patches
// and high residuals, then verify with an independent backward pass.
bool flow(const Pyramid &a,const Pyramid &b,Pt p,Pt &q) {
  Pt delta;
  for(int level=2;level>=0;--level) {
    const auto &src=a[level], &dst=b[level];
    Pt origin=p*(1./(1<<level));
    delta=delta*2;
    if(!src.safe(origin)) continue;
    double xx=0,xy=0,yy=0,I[49],dx[49],dy[49];
    int k=0;
    for(int j=-3;j<=3;++j)for(int i=-3;i<=3;++i,++k) {
      Pt u=origin+Pt{double(i),double(j)};
      I[k]=src.interp(u);
      dx[k]=(src.interp(u+Pt{1,0})-src.interp(u-Pt{1,0}))*.5;
      dy[k]=(src.interp(u+Pt{0,1})-src.interp(u-Pt{0,1}))*.5;
      xx+=dx[k]*dx[k]; xy+=dx[k]*dy[k]; yy+=dy[k]*dy[k];
    }
    double det=xx*yy-xy*xy;
    if(det<1 || det/(xx+yy)<80) {
      if(!level)return false;
      continue;
    }
    for(int iter=0;iter<8;++iter) {
      Pt pos=origin+delta;
      if(!dst.safe(pos))return false;
      double bx=0,by=0,error=0;
      k=0;
      for(int j=-3;j<=3;++j)for(int i=-3;i<=3;++i,++k) {
        double diff=I[k]-dst.interp(pos+Pt{double(i),double(j)});
        bx+=dx[k]*diff; by+=dy[k]*diff; error+=std::abs(diff);
      }
      Pt step{(yy*bx-xy*by)/det,(xx*by-xy*bx)/det};
      delta=delta+step;
      if(step.length()<.04 || iter==7) {
        if(!level && error/49>24)return false;
        break;
      }
    }
  }
  q=p+delta;
  return b[0].safe(q);
}
struct Feature {Pt ref,now;};
struct Track {
  Pt center;
  double width=0,height=0;
  vector<Feature> features;
  size_t initial=0;
  void seed(const Image &im,const double *box) {
    features.clear();
    width=box[2]*im.w; height=box[3]*im.h;
    center={box[0]*im.w+width/2,box[1]*im.h+height/2};
    if(width<12||height<12)return;
    struct Candidate {double score;Pt p;};
    vector<Candidate> candidates;
    for(int y=std::max(6,int(center.y-height*.45));y<std::min(im.h-6.,center.y+height*.45);y+=2)
      for(int x=std::max(6,int(center.x-width*.45));x<std::min(im.w-6.,center.x+width*.45);x+=2) {
        double xx=0,xy=0,yy=0;
        for(int j=y-2;j<=y+2;j++)for(int i=x-2;i<=x+2;i++) {
          double dx=im.at(i+1,j)-im.at(i-1,j),dy=im.at(i,j+1)-im.at(i,j-1);
          xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;
        }
        double score=(xx*yy-xy*xy)/(xx+yy+1);
        if(score>1200)candidates.push_back({score,{double(x),double(y)}});
      }
    std::sort(candidates.begin(),candidates.end(),[](auto a,auto b){return a.score>b.score;});
    for(auto c:candidates) {
      if(std::none_of(features.begin(),features.end(),[&](auto f){return (f.ref-c.p).length()<5;}))
        features.push_back({c.p,c.p});
      if(features.size()==52)break;
    }
    initial=features.size();
  }
  void update(const Pyramid &prev,const Pyramid &next) {
    vector<Feature> good;
    for(auto f:features) {
      Pt q,back;
      if(flow(prev,next,f.now,q)&&flow(next,prev,q,back)&&(back-f.now).length()<1.6)
        good.push_back({f.ref,q});
    }
    features.swap(good);
  }
  bool estimate(const Image &im,double *out) {
    if(features.size()<6)return false;
    vector<double> angles,scales,xs,ys,top,bottom;
    for(auto a:features)for(auto b:features) {
      Pt d=a.ref-b.ref,e=a.now-b.now;
      if(d.length()<.22*std::max(width,height))continue;
      angles.push_back(std::atan2(e.y*d.x-e.x*d.y,e.x*d.x+e.y*d.y));
      scales.push_back(e.length()/d.length());
    }
    if(scales.size()<10)return false;
    double scale=median(scales),angle=median(angles);
    if(scale<.35||scale>3)return false;
    double u=scale*std::cos(angle),v=scale*std::sin(angle);
    auto origin=[&](Feature f){
      Pt d=f.ref-center;
      return f.now-Pt{u*d.x-v*d.y,v*d.x+u*d.y};
    };
    for(auto f:features){Pt r=origin(f);xs.push_back(r.x);ys.push_back(r.y);}
    Pt m{median(xs),median(ys)};
    features.erase(std::remove_if(features.begin(),features.end(),[&](Feature f){
      return (origin(f)-m).length()>std::max(4.,std::min(width,height)*scale*.13);
    }),features.end());
    double confidence=double(features.size())/initial;
    if(features.size()<6||confidence<.32)return false;
    for(auto f:features) {
      double shift=f.now.x-m.x-(f.ref.x-center.x)*scale;
      if(f.ref.y<center.y-.12*height)top.push_back(shift);
      if(f.ref.y>center.y+.12*height)bottom.push_back(shift);
    }
    double lean=top.size()>1&&bottom.size()>1?std::abs(median(top)-median(bottom))/(height*scale):0;
    double w=width*std::abs(u)+height*std::abs(v),h=height*std::abs(u)+width*std::abs(v);
    if(m.x<.3*w||m.y<.3*h||m.x>im.w-.3*w||m.y>im.h-.3*h)return false;
    double sx=0,sy=0;
    for(int y=std::max(1,int(m.y-h/2));y<std::min(im.h-1.,m.y+h/2);y+=2)
      for(int x=std::max(1,int(m.x-w/2));x<std::min(im.w-1.,m.x+w/2);x+=2)
        if(std::abs(im.at(x+1,y)-im.at(x-1,y))+std::abs(im.at(x,y+1)-im.at(x,y-1))>65){
          sx+=(x-m.x)*(x-m.x);sy+=(y-m.y)*(y-m.y);
        }
    double result[]={(m.x-w/2)/im.w,(m.y-h/2)/im.h,w/im.w,h/im.h,angle*180/3.141592653589793,
      confidence,lean,w*height/(h*width),sy>0?std::sqrt(sx/sy):0};
    std::copy(result,result+9,out);
    return true;
  }
};
struct State {Pyramid prev,next;Track tracks[2];};
}
void *DengeCreate(){return new State;}
void DengeDestroy(void *state){delete static_cast<State*>(state);}
void DengeFrame(void *state,const uint8_t *pixels,int width,int height,int stride,
                double aspect,const double *boxes,int reset,double *out) {
  std::fill(out,out+18,0.);
  if(!state||!pixels||width<48||height<48||stride<width||aspect<=0)return;
  auto &s=*static_cast<State*>(state);
  // Same centered aspect-fill crop as AVCaptureVideoPreviewLayer.
  int cw=std::min(width,int(height*aspect)),ch=std::min(height,int(width/aspect));
  double factor=std::min(1.,640./std::max(cw,ch));
  auto &im=s.next[0];
  im.resize(int(cw*factor),int(ch*factor));
  if(im.w<24||im.h<24)return;
  for(int y=0;y<im.h;y++) {
    const auto *row=pixels+((height-ch)/2+y*ch/im.h)*stride+(width-cw)/2;
    for(int x=0;x<im.w;x++) im.pixels[y*im.w+x]=row[x*cw/im.w];
  }
  for(int level=1;level<3;level++) {
    auto &src=s.next[level-1],&dst=s.next[level];
    dst.resize(src.w/2,src.h/2);
    for(int y=0;y<dst.h;y++)for(int x=0;x<dst.w;x++)
      dst.pixels[y*dst.w+x]=.25f*(src.at(2*x,2*y)+src.at(2*x+1,2*y)+src.at(2*x,2*y+1)+src.at(2*x+1,2*y+1));
  }
  for(int i=0;i<2;i++){
    auto &t=s.tracks[i];
    if(reset)t.seed(im,boxes+i*4);
    else if(im.w==s.prev[0].w&&im.h==s.prev[0].h)t.update(s.prev,s.next);
    else t.features.clear();
    if(!t.estimate(im,out+9*i))t.features.clear();
  }
  s.prev.swap(s.next);
}
