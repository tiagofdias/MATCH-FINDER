package com.tiagofdias.matchfinder;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppLauncher")
public class AppLauncherPlugin extends Plugin {

    @PluginMethod
    public void openChooser(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("URL is required");
            return;
        }

        final String finalUrl = url;
        android.util.Log.d("AppLauncher", "Received request to open URL: " + finalUrl);

        try {
            getActivity().runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW);
                        intent.setData(Uri.parse(finalUrl));
                        
                        // Create a chooser intent
                        Intent chooser = Intent.createChooser(intent, "Abrir transmissão com...");
                        
                        // Start the chooser activity
                        getActivity().startActivity(chooser);
                        
                        JSObject ret = new JSObject();
                        ret.put("success", true);
                        call.resolve(ret);
                    } catch (Exception e) {
                        android.util.Log.e("AppLauncher", "Error starting activity", e);
                        call.reject("Could not open chooser on UI thread: " + e.getMessage(), e);
                    }
                }
            });
        } catch (Exception e) {
            android.util.Log.e("AppLauncher", "Error queuing runOnUiThread", e);
            call.reject("Could not queue runOnUiThread: " + e.getMessage(), e);
        }
    }
}
