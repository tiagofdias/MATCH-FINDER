package com.tiagofdias.matchfinder;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(name = "AppLauncher")
public class AppLauncherPlugin extends Plugin {

    private static final String TAG = "AppLauncher";

    @PluginMethod
    public void openChooser(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("URL is required");
            return;
        }

        final String finalUrl = url;
        Log.d(TAG, "Opening chooser for URL: " + finalUrl);

        getActivity().runOnUiThread(() -> {
            try {
                PackageManager pm = getActivity().getPackageManager();

                // Primary intent: open with the original HTTPS URL
                Intent primaryIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(finalUrl));

                // Collect extra YouTube-compatible app intents
                List<Intent> extraIntents = new ArrayList<>();
                Set<String> seenPackages = new HashSet<>();

                // Add packages from the primary intent first
                List<ResolveInfo> primaryApps = pm.queryIntentActivities(primaryIntent, 0);
                for (ResolveInfo ri : primaryApps) {
                    seenPackages.add(ri.activityInfo.packageName);
                }

                // If URL is YouTube, also search for apps using vnd.youtube:// and youtube:// schemes
                if (finalUrl.contains("youtube.com") || finalUrl.contains("youtu.be")) {
                    // Extract the path portion after the domain
                    String path = finalUrl
                        .replaceFirst("https?://(?:www\\.)?youtube\\.com/?", "")
                        .replaceFirst("https?://youtu\\.be/?", "");

                    String[] ytSchemes = {"vnd.youtube", "youtube"};

                    for (String scheme : ytSchemes) {
                        Uri ytUri = Uri.parse(scheme + "://" + path);
                        Intent ytIntent = new Intent(Intent.ACTION_VIEW, ytUri);
                        List<ResolveInfo> ytApps = pm.queryIntentActivities(ytIntent, 0);

                        for (ResolveInfo ri : ytApps) {
                            String pkg = ri.activityInfo.packageName;
                            if (!seenPackages.contains(pkg)) {
                                seenPackages.add(pkg);
                                // Create an intent targeting this specific app with the HTTPS URL
                                Intent appIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(finalUrl));
                                appIntent.setPackage(pkg);
                                extraIntents.add(appIntent);
                                Log.d(TAG, "Found YouTube-compatible app: " + pkg);
                            }
                        }
                    }
                }

                // Build the chooser dialog
                Intent chooser = Intent.createChooser(primaryIntent, "Abrir transmissão com...");

                if (!extraIntents.isEmpty()) {
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS,
                        extraIntents.toArray(new Intent[0]));
                }

                getActivity().startActivity(chooser);

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("extraAppsFound", extraIntents.size());
                call.resolve(ret);

            } catch (Exception e) {
                Log.e(TAG, "Error opening chooser", e);
                call.reject("Could not open chooser: " + e.getMessage(), e);
            }
        });
    }
}
