package tr.robot

import android.content.Context
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.camera.video.*
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import expo.modules.kotlin.viewevent.EventDispatcher
import java.io.File
import java.util.concurrent.Executors
import org.json.JSONArray
import org.opencv.android.OpenCVLoader
import org.opencv.core.*
import org.opencv.imgproc.Imgproc
import org.opencv.video.Video
import kotlin.math.*

class RobotModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RobotCamera")
    View(RobotView::class) {
      Events("onFrame","onIssue")
      Prop("regions") { view: RobotView, value: String -> view.regions=value }
      Prop("record") { view: RobotView, value: String -> view.record(value) }
    }
  }
}

class RobotView(context: Context, app: AppContext): ExpoView(context,app) {
  override val shouldUseAndroidLayout = true
  private val onFrame by EventDispatcher()
  private val onIssue by EventDispatcher()
  private val preview=PreviewView(context)
  private val main=ContextCompat.getMainExecutor(context)
  companion object { private val worker=Executors.newSingleThreadExecutor() }
  private var provider:ProcessCameraProvider?=null
  private var capture:VideoCapture<Recorder>?=null
  private var recording:Recording?=null
  @Volatile var regions="[]"
  private var current=""
  private var tracks=listOf<Track?>()
  private var previous:Mat?=null
  private var last=0L

  init {
    keepScreenOn=true
    preview.implementationMode=PreviewView.ImplementationMode.COMPATIBLE
    addView(preview,LayoutParams(-1,-1))
    preview.addOnLayoutChangeListener { _,l,t,r,b,ol,ot,or,ob ->
      if(r-l!=or-ol || b-t!=ob-ot) bind()
    }
  }

  private fun issue(text:String)=onIssue(mapOf("message" to text))

  private fun bind(){
    val future=ProcessCameraProvider.getInstance(context)
    future.addListener({
      if(!isAttachedToWindow)return@addListener
      try {
        check(OpenCVLoader.initLocal())
        val p=future.get()
        provider=p
        p.unbindAll()
        val live=Preview.Builder().build()
        live.setSurfaceProvider(preview.surfaceProvider)
        val analysis=ImageAnalysis.Builder()
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        analysis.setAnalyzer(worker){ image ->
          try { analyze(image) } catch(e:Exception){ issue("Görüntü işlenemedi") }
          finally { image.close() }
        }
        val video=VideoCapture.withOutput(Recorder.Builder()
          .setQualitySelector(QualitySelector.fromOrderedList(listOf(Quality.HD,Quality.SD))).build())
        val group=UseCaseGroup.Builder().setViewPort(requireNotNull(preview.viewPort))
          .addUseCase(live).addUseCase(analysis)
        val owner=appContext.currentActivity as LifecycleOwner
        try {
          p.bindToLifecycle(owner,CameraSelector.DEFAULT_BACK_CAMERA,group.addUseCase(video).build())
          capture=video
        } catch(e:Exception){
          capture=null
          p.bindToLifecycle(owner,CameraSelector.DEFAULT_BACK_CAMERA,UseCaseGroup.Builder()
            .setViewPort(requireNotNull(preview.viewPort)).addUseCase(live).addUseCase(analysis).build())
          issue("Video kullanılamıyor. Ölçümler kaydedilecek.")
        }
      } catch(e:Exception){ issue("Kamera başlatılamadı") }
    },main)
  }

  fun record(id:String){
    recording?.stop()
    recording=null
    if(!id.matches(Regex("[0-9]+"))) return
    val recorder=capture?.output ?: return issue("Video kaydı yok")
    try {
      val file=File(context.filesDir,"$id.mp4")
      recording=recorder.prepareRecording(context,FileOutputOptions.Builder(file).build())
        .start(main){ if(it is VideoRecordEvent.Finalize && it.hasError()) issue("Video kaydedilemedi") }
    } catch(e:Exception){issue("Kayıt başlatılamadı")}
  }

  override fun onDetachedFromWindow(){
    record("")
    provider?.unbindAll()
    worker.execute { previous?.release(); previous=null; current="" }
    super.onDetachedFromWindow()
  }

  private fun analyze(image:ImageProxy){
    val now=image.imageInfo.timestamp
    if(now-last<50000000L)return
    last=now
    val plane=image.planes.first()
    val full=Mat(image.height,image.width,CvType.CV_8UC1,plane.buffer,plane.rowStride.toLong())
    val c=image.cropRect
    val crop=full.submat(c.top,c.bottom,c.left,c.right)
    val gray=Mat()
    val scale=min(1.0,640.0/max(c.width(),c.height()))
    Imgproc.resize(crop,gray,Size(),scale,scale)
    crop.release()
    full.release()
    when(image.imageInfo.rotationDegrees){
      90->Core.rotate(gray,gray,Core.ROTATE_90_CLOCKWISE)
      180->Core.rotate(gray,gray,Core.ROTATE_180)
      270->Core.rotate(gray,gray,Core.ROTATE_90_COUNTERCLOCKWISE)
    }
    val old=previous
    previous=gray
    try {
      val key=regions
      val boxes=JSONArray(key)
      val reload=current!=key || old?.size()!=gray.size()
      if(reload){
        tracks=List(boxes.length()){i->boxes.optJSONArray(i)?.let { Track(gray,it) }}
        current=key
      }
      val data=tracks.map { track ->
        if(!reload && old!=null)track?.step(old,gray)
        track?.result(gray) ?: emptyList<Double>()
      }
      onFrame(mapOf("tracks" to data,"key" to key))
    } finally { old?.release() }
  }
}
