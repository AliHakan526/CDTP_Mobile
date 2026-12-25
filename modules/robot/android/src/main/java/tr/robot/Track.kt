package tr.robot

import org.json.JSONArray
import org.opencv.core.*
import org.opencv.imgproc.Imgproc
import org.opencv.video.Video
import kotlin.math.*

// Sparse pyramidal Lucas-Kanade with an upright feature reference.
// Estimate a robust similarity transform from separated pairs.
private fun List<Double>.median()=sorted()[size/2]
private fun Point.dist(q:Point)=hypot(x-q.x,y-q.y)
class Track(gray:Mat,b:JSONArray){
  private val w=b.getDouble(2)*gray.cols()
  private val h=b.getDouble(3)*gray.rows()
  private val center=Point(b.getDouble(0)*gray.cols()+w/2,b.getDouble(1)*gray.rows()+h/2)
  private val initial:Int
  private var pairs:List<Pair<Point,Point>>
  init {
    val mask=Mat.zeros(gray.size(),CvType.CV_8U)
    val corners=MatOfPoint()
    Imgproc.rectangle(mask,Point(center.x-w*.46,center.y-h*.46),
      Point(center.x+w*.46,center.y+h*.46),Scalar(255.0),-1)
    Imgproc.goodFeaturesToTrack(gray,corners,70,.02,4.0,mask)
    pairs=corners.toList().map { it to it }
    initial=pairs.size
    mask.release()
    corners.release()
  }

  fun step(old:Mat,gray:Mat){
    if(pairs.size<6)return
    val src=MatOfPoint2f(*pairs.map{it.second}.toTypedArray())
    val dst=MatOfPoint2f()
    val ok=MatOfByte()
    val err=MatOfFloat()
    try {
      Video.calcOpticalFlowPyrLK(old,gray,src,dst,ok,err)
      val flags=ok.toArray()
      val errors=err.toArray()
      pairs=dst.toList().mapIndexedNotNull { i,p ->
        if(flags[i].toInt()==1 && errors[i]<24 && p.x>=0 && p.y>=0 &&
          p.x<gray.cols() && p.y<gray.rows()) pairs[i].first to p else null
      }
    } finally { src.release(); dst.release(); ok.release(); err.release() }
  }

  fun result(gray:Mat):List<Double>{
    val angles=mutableListOf<Double>()
    val scales=mutableListOf<Double>()
    for((i,p) in pairs.withIndex()) for(j in 0 until i){
      val (a,b)=p
      val (c,d)=pairs[j]
      if(a.dist(c)<max(w,h)*.22)continue
      val delta=atan2(b.y-d.y,b.x-d.x)-atan2(a.y-c.y,a.x-c.x)
      angles.add(atan2(sin(delta),cos(delta)))
      scales.add(b.dist(d)/a.dist(c))
    }
    if(angles.size<5 || pairs.size<6)return emptyList()
    val r=angles.median()
    val s=scales.median()
    val u=cos(r)*s
    val v=sin(r)*s
    fun offset(a:Point,b:Point)=Point(b.x-u*(a.x-center.x)+v*(a.y-center.y),
      b.y-v*(a.x-center.x)-u*(a.y-center.y))
    val offsets=pairs.map{offset(it.first,it.second)}
    val mid=Point(offsets.map{it.x}.median(),offsets.map{it.y}.median())
    pairs=pairs.filter{offset(it.first,it.second).dist(mid)<max(4.0,min(w,h)*s*.13)}
    val confidence=pairs.size.toDouble()/initial
    if(confidence<.32 || pairs.size<6 || s !in .35..3.0)return emptyList()
    val width=abs(u)*w+abs(v)*h
    val height=abs(u)*h+abs(v)*w
    val upper=pairs.filter{it.first.y<center.y-h*.12}
    val lower=pairs.filter{it.first.y>center.y+h*.12}
    fun shift(group:List<Pair<Point,Point>>)=group.map{(it.second.x-mid.x)-(it.first.x-center.x)*s}.median()
    val lean=if(upper.size>=2 && lower.size>=2)abs(shift(upper)-shift(lower))/(h*s) else 0.0
    // Edge spread inside the moving ROI gives independent silhouette evidence.
    val left=max(0,(mid.x-width*.5).toInt())
    val right=min(gray.cols(),(mid.x+width*.5).toInt())
    val top=max(0,(mid.y-height*.5).toInt())
    val bottom=min(gray.rows(),(mid.y+height*.5).toInt())
    if((right-left)<width*.8 || (bottom-top)<height*.8)return emptyList()
    val roi=gray.submat(top,bottom,left,right)
    val edges=Mat()
    val spread=try {
      Imgproc.Canny(roi,edges,55.0,125.0)
      val moments=Imgproc.moments(edges,true)
      if(moments.m00>=20 && moments.mu02>0) sqrt(moments.mu20/moments.mu02) else 0.0
    } finally { roi.release(); edges.release() }
    return listOf((mid.x-width/2)/gray.cols(),(mid.y-height/2)/gray.rows(),
      width/gray.cols(),height/gray.rows(),Math.toDegrees(r),confidence,lean,width/height*h/w,spread)
  }
}
