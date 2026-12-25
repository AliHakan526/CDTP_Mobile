#include "DengeMarkers.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

namespace {
struct Pt {
  double x=0,y=0;
  Pt operator+(Pt q) const { return {x+q.x,y+q.y}; }
  Pt operator-(Pt q) const { return {x-q.x,y-q.y}; }
  Pt operator*(double s) const { return {x*s,y*s}; }
  double length() const { return std::hypot(x,y); }
};
double cross(Pt a,Pt b) { return a.x*b.y-a.y*b.x; }
using Quad=std::array<Pt,4>;

// 4x4 payload of each accepted id, row by row, white = 1.
struct Code { int id; uint16_t bits; };
constexpr Code codes[]={{0,0xb532},{1,0x0f9a},{2,0x332d},{3,0x9946},{4,0x549e},
                        {10,0xf991},{11,0x11a7},{12,0x0eb7},{13,0x2a0f}};

struct Image {
  const uint8_t *pixels;
  int w,h,stride;
  int at(int x,int y) const { return pixels[y*stride+x]; }
  bool safe(Pt p) const { return p.x>=0 && p.y>=0 && p.x<w-1 && p.y<h-1; }
  double interp(Pt p) const {
    int x=int(p.x),y=int(p.y);
    double a=p.x-x,b=p.y-y;
    return (1-b)*((1-a)*at(x,y)+a*at(x+1,y))+b*((1-a)*at(x,y+1)+a*at(x+1,y+1));
  }
};

// Dark = clearly below the local mean. The one pixel frame stays clear so
// border following never leaves the image.
void threshold(const Image &im,int radius,std::vector<uint8_t> &dark) {
  const int w=im.w,h=im.h;
  std::vector<uint32_t> sum(size_t(w+1)*(h+1));
  for(int y=0;y<h;y++) {
    uint32_t row=0;
    for(int x=0;x<w;x++) {
      row+=im.at(x,y);
      sum[size_t(y+1)*(w+1)+x+1]=sum[size_t(y)*(w+1)+x+1]+row;
    }
  }
  dark.assign(size_t(w)*h,0);
  for(int y=1;y<h-1;y++) {
    const int top=std::max(0,y-radius),bottom=std::min(h,y+radius+1);
    for(int x=1;x<w-1;x++) {
      const int left=std::max(0,x-radius),right=std::min(w,x+radius+1);
      const uint32_t total=sum[size_t(bottom)*(w+1)+right]-sum[size_t(top)*(w+1)+right]
                          -sum[size_t(bottom)*(w+1)+left]+sum[size_t(top)*(w+1)+left];
      dark[size_t(y)*w+x]=(im.at(x,y)+7)*(bottom-top)*(right-left)<int(total);
    }
  }
}

// Moore neighbour border following from a pixel whose left side is light.
void trace(std::vector<uint8_t> &dark,int w,int x,int y,size_t limit,std::vector<Pt> &border) {
  static constexpr int dx[]={-1,-1,0,1,1,1,0,-1},dy[]={0,-1,-1,-1,0,1,1,1};
  border.clear();
  const int sx=x,sy=y;
  int from=0,first=-1;
  while(border.size()<limit) {
    dark[size_t(y)*w+x]=2;
    int dir=-1;
    for(int k=1;k<=8;k++) {
      const int d=(from+k)&7;
      if(dark[size_t(y+dy[d])*w+x+dx[d]]) { dir=d; break; }
    }
    if(dir<0)return;
    if(x==sx && y==sy) {
      if(dir==first)return;
      if(first<0)first=dir;
    }
    border.push_back({double(x),double(y)});
    x+=dx[dir]; y+=dy[dir];
    // Resume from the light neighbour examined just before this step.
    from=(dir+(dir&1?5:6))&7;
  }
  border.clear();
}

bool quad(const std::vector<Pt> &border,Quad &q) {
  Pt mean;
  for(Pt p:border)mean=mean+p;
  mean=mean*(1./border.size());
  auto farthest=[&](Pt o){
    return *std::max_element(border.begin(),border.end(),[&](Pt a,Pt b){return (a-o).length()<(b-o).length();});
  };
  const Pt a=farthest(mean),c=farthest(a),axis=c-a;
  Pt b=a,d=a;
  double high=0,low=0;
  for(Pt p:border) {
    const double side=cross(axis,p-a);
    if(side<high){high=side;b=p;}
    if(side>low){low=side;d=p;}
  }
  q={a,b,c,d};
  double shortest=1e9,longest=0;
  for(int i=0;i<4;i++) {
    const Pt e=q[(i+1)%4]-q[i],f=q[(i+2)%4]-q[(i+1)%4];
    if(cross(e,f)<=0)return false;
    shortest=std::min(shortest,e.length()); longest=std::max(longest,e.length());
  }
  if(shortest<9||longest>shortest*6)return false;
  const double slack=std::max(1.8,shortest*.07);
  for(Pt p:border) {
    double best=1e9;
    for(int i=0;i<4;i++) {
      const Pt e=q[(i+1)%4]-q[i];
      best=std::min(best,std::abs(cross(e,p-q[i]))/e.length());
    }
    if(best>slack)return false;
  }
  return true;
}

// Fit each side to the strongest dark-to-light step across it, then intersect.
bool refine(const Image &im,Quad &q) {
  Pt origin[4],along[4];
  for(int i=0;i<4;i++) {
    const Pt a=q[i],e=q[(i+1)%4]-a;
    const double length=e.length();
    const Pt t=e*(1/length),n{t.y,-t.x};
    const double reach=std::min(3.,length*.1);
    const int count=std::min(40,std::max(6,int(length)));
    std::vector<Pt> edge;
    for(int k=0;k<count;k++) {
      const Pt p=a+e*(.12+.76*k/(count-1));
      double weight=0,offset=0;
      for(double s=-reach;s<=reach;s+=.5) {
        const Pt u=p+n*(s-.6),v=p+n*(s+.6);
        if(!im.safe(u)||!im.safe(v))continue;
        const double step=std::max(0.,im.interp(v)-im.interp(u));
        weight+=step*step; offset+=step*step*s;
      }
      if(weight>100)edge.push_back(p+n*(offset/weight));
    }
    if(edge.size()<5)return false;
    Pt m;
    for(Pt p:edge)m=m+p;
    m=m*(1./edge.size());
    double xx=0,xy=0,yy=0;
    for(Pt p:edge){const Pt r=p-m;xx+=r.x*r.x;xy+=r.x*r.y;yy+=r.y*r.y;}
    const double angle=.5*std::atan2(2*xy,xx-yy);
    origin[i]=m; along[i]={std::cos(angle),std::sin(angle)};
  }
  Quad r;
  for(int i=0;i<4;i++) {
    const int j=(i+3)%4;
    const double det=cross(along[j],along[i]);
    if(std::abs(det)<.1)return false;
    r[i]=origin[j]+along[j]*(cross(origin[i]-origin[j],along[i])/det);
    if((r[i]-q[i]).length()>4)return false;
  }
  q=r;
  return true;
}

// Unit square to image, top-left, top-right, bottom-right, bottom-left.
struct Plane {
  Pt o; double a,b,d,e,g,h;
  explicit Plane(const Quad &q):o(q[0]) {
    const Pt u=q[1]-q[2],v=q[3]-q[2],s=q[0]-q[1]+q[2]-q[3];
    const double det=cross(u,v);
    g=cross(s,v)/det; h=cross(u,s)/det;
    a=q[1].x-o.x+g*q[1].x; b=q[3].x-o.x+h*q[3].x;
    d=q[1].y-o.y+g*q[1].y; e=q[3].y-o.y+h*q[3].y;
  }
  Pt at(double x,double y) const {
    const double z=g*x+h*y+1;
    return {(a*x+b*y+o.x)/z,(d*x+e*y+o.y)/z};
  }
};

bool decode(const Image &im,Quad &q,int &id) {
  const Plane plane(q);
  auto sample=[&](double x,double y) {
    double total=0;int n=0;
    for(double i:{-.22,0.,.22})for(double j:{-.22,0.,.22}) {
      const Pt p=plane.at((x+i)/6,(y+j)/6);
      if(im.safe(p)){total+=im.interp(p);n++;}
    }
    return n?total/n:-1;
  };
  double cell[6][6],ink=0,paper=0;
  int papers=0;
  for(int y=0;y<6;y++)for(int x=0;x<6;x++) {
    cell[y][x]=sample(x+.5,y+.5);
    if(x%5==0||y%5==0)ink+=cell[y][x]/20;
  }
  for(int i=0;i<6;i++)for(double v:{sample(i+.5,-.5),sample(i+.5,6.5),sample(-.5,i+.5),sample(6.5,i+.5)})
    if(v>=0){paper+=v;papers++;}
  if(papers<12)return false;
  paper/=papers;
  if(paper-ink<22)return false;
  const double middle=(ink+paper)/2;
  uint16_t bits=0;
  for(int y=0;y<6;y++)for(int x=0;x<6;x++) {
    const bool white=cell[y][x]>middle;
    if(x%5==0||y%5==0){if(white)return false;}
    else bits=uint16_t(bits<<1|white);
  }
  for(int turn=0;turn<4;turn++) {
    for(Code c:codes)if(c.bits==bits) {
      std::rotate(q.begin(),q.begin()+turn,q.end());
      id=c.id;
      return true;
    }
    uint16_t next=0;  // Quarter turn, so the second corner becomes the first.
    for(int y=0;y<4;y++)for(int x=0;x<4;x++)next=uint16_t(next<<1|(bits>>(15-(x*4+3-y))&1));
    bits=next;
  }
  return false;
}
double area(const Quad &q) { return std::abs(cross(q[2]-q[0],q[3]-q[1]))/2; }
}

int DengeDetect(const uint8_t *pixels,int width,int height,int stride,double aspect,
                double *out,int capacity) {
  if(!pixels||width<48||height<48||stride<width||aspect<=0)return 0;
  const int cw=std::min(width,int(height*aspect)),ch=std::min(height,int(width/aspect));
  if(cw<48||ch<48)return 0;
  const Image im{pixels+(height-ch)/2*stride+(width-cw)/2,cw,ch,stride};
  struct Hit { int id; Quad q; };
  std::vector<Hit> hits;
  std::vector<uint8_t> dark;
  std::vector<Pt> border;
  // The small window follows distant markers, the large one uneven light up close.
  for(int radius:{7,25}) {
    threshold(im,radius,dark);
    for(int y=1;y<ch-1;y++)for(int x=1;x<cw-1;x++) {
      if(dark[size_t(y)*cw+x]!=1||dark[size_t(y)*cw+x-1])continue;
      trace(dark,cw,x,y,size_t(cw+ch)*2,border);
      if(border.size()<36)continue;
      Quad q;int id;
      if(!quad(border,q)||!refine(im,q)||!decode(im,q,id))continue;
      auto same=std::find_if(hits.begin(),hits.end(),[&](const Hit &h){return h.id==id;});
      if(same==hits.end())hits.push_back({id,q});
      else if(area(q)>area(same->q))same->q=q;
    }
  }
  int count=0;
  for(const Hit &hit:hits) {
    if(count==capacity)break;
    double *row=out+9*count++;
    row[0]=hit.id;
    for(int i=0;i<4;i++){row[1+2*i]=(hit.q[i].x+.5)/cw;row[2+2*i]=(hit.q[i].y+.5)/ch;}
  }
  return count;
}
