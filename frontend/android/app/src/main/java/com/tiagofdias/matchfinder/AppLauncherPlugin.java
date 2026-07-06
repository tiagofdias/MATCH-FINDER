package com.tiagofdias.matchfinder;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.util.Log;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.ImageView;
import android.widget.TextView;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "AppLauncher")
public class AppLauncherPlugin extends Plugin {

    private static final String TAG = "AppLauncher";

    private static class AppOption {
        String packageName;
        String activityName;
        String label;
        Drawable icon;

        AppOption(String packageName, String activityName, String label, Drawable icon) {
            this.packageName = packageName;
            this.activityName = activityName;
            this.label = label;
            this.icon = icon;
        }
    }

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
                Map<String, AppOption> appMap = new LinkedHashMap<>();

                // 1. Find apps that handle vnd.youtube:// and youtube:// schemes first
                //    (these are YouTube-compatible apps like ReVanced, NewPipe, etc.)
                if (finalUrl.contains("youtube.com") || finalUrl.contains("youtu.be")) {
                    String path = finalUrl
                        .replaceFirst("https?://(?:www\\.)?youtube\\.com/?", "")
                        .replaceFirst("https?://youtu\\.be/?", "");

                    String[] schemes = {"vnd.youtube", "youtube"};
                    for (String scheme : schemes) {
                        Uri uri = Uri.parse(scheme + "://" + path);
                        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                        List<ResolveInfo> apps = pm.queryIntentActivities(intent, 0);
                        for (ResolveInfo ri : apps) {
                            String pkg = ri.activityInfo.packageName;
                            if (!appMap.containsKey(pkg)) {
                                String label = ri.loadLabel(pm).toString();
                                Drawable icon = ri.loadIcon(pm);
                                appMap.put(pkg, new AppOption(pkg, ri.activityInfo.name, label, icon));
                                Log.d(TAG, "Found YT app: " + pkg + " (" + label + ")");
                            }
                        }
                    }
                }

                // 2. Find apps that handle the HTTPS URL (browsers, etc.)
                Intent httpsIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(finalUrl));
                List<ResolveInfo> httpsApps = pm.queryIntentActivities(httpsIntent, 0);
                for (ResolveInfo ri : httpsApps) {
                    String pkg = ri.activityInfo.packageName;
                    if (!appMap.containsKey(pkg)) {
                        String label = ri.loadLabel(pm).toString();
                        Drawable icon = ri.loadIcon(pm);
                        appMap.put(pkg, new AppOption(pkg, ri.activityInfo.name, label, icon));
                        Log.d(TAG, "Found browser app: " + pkg + " (" + label + ")");
                    }
                }

                List<AppOption> options = new ArrayList<>(appMap.values());
                Log.d(TAG, "Total apps found: " + options.size());

                // If only one app found, just open it directly
                if (options.size() <= 1) {
                    Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(finalUrl));
                    getActivity().startActivity(fallback);
                    JSObject ret = new JSObject();
                    ret.put("success", true);
                    ret.put("appsFound", options.size());
                    call.resolve(ret);
                    return;
                }

                // Build a custom AlertDialog showing all discovered apps
                ArrayAdapter<AppOption> adapter = new ArrayAdapter<AppOption>(
                    getActivity(),
                    android.R.layout.select_dialog_item,
                    android.R.id.text1,
                    options
                ) {
                    @Override
                    public View getView(int position, View convertView, ViewGroup parent) {
                        View view = super.getView(position, convertView, parent);
                        TextView text = view.findViewById(android.R.id.text1);
                        AppOption opt = getItem(position);
                        text.setText(opt.label);
                        text.setCompoundDrawablesRelativeWithIntrinsicBounds(opt.icon, null, null, null);
                        text.setCompoundDrawablePadding(40);
                        text.setPadding(40, 30, 40, 30);
                        text.setTextSize(16);
                        return view;
                    }
                };

                new AlertDialog.Builder(getActivity())
                    .setTitle("Abrir transmissão com...")
                    .setAdapter(adapter, (dialog, which) -> {
                        AppOption chosen = options.get(which);
                        Log.d(TAG, "User chose: " + chosen.packageName);

                        // Try opening with the chosen app
                        Intent launchIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(finalUrl));
                        launchIntent.setPackage(chosen.packageName);

                        try {
                            getActivity().startActivity(launchIntent);
                        } catch (Exception e) {
                            // If HTTPS doesn't work for this app, try vnd.youtube://
                            Log.d(TAG, "HTTPS failed for " + chosen.packageName + ", trying vnd.youtube://");
                            try {
                                String path = finalUrl
                                    .replaceFirst("https?://(?:www\\.)?youtube\\.com/?", "")
                                    .replaceFirst("https?://youtu\\.be/?", "");
                                Intent ytIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("vnd.youtube://" + path));
                                ytIntent.setPackage(chosen.packageName);
                                getActivity().startActivity(ytIntent);
                            } catch (Exception e2) {
                                Log.e(TAG, "Failed to launch " + chosen.packageName, e2);
                            }
                        }
                    })
                    .setNegativeButton("Cancelar", null)
                    .show();

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("appsFound", options.size());
                call.resolve(ret);

            } catch (Exception e) {
                Log.e(TAG, "Error building chooser", e);
                call.reject("Could not open chooser: " + e.getMessage(), e);
            }
        });
    }
}
