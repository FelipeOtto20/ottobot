# Android creates these components by the names registered in AndroidManifest.xml.
-keep public class * extends android.app.Activity {
    public <init>();
}
-keep public class * extends android.app.Service {
    public <init>();
}
-keep public class * extends android.content.BroadcastReceiver {
    public <init>();
}

# WebView discovers the bridge methods by annotation and JavaScript calls their names.
-keep class com.otto.bot.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes RuntimeVisibleAnnotations,AnnotationDefault,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
