package com.tiagofdias.matchfinder;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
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

    /**
     * A single app that can open the link, together with the exact intent
     * (and therefore the exact scheme) it was discovered with. Launching that
     * stored intent guarantees the app receives a URI it actually handles
     * (e.g. vnd.youtube:// for ReVanced/RXC, https:// for browsers/RTP/SIC/TVI).
     */
    private static class AppOption {
        final String packageName;
        final String label;
        final Drawable icon;
        final Intent launchIntent;

        AppOption(String packageName, String label, Drawable icon, Intent launchIntent) {
            this.packageName = packageName;
            this.label = label;
            this.icon = icon;
            this.launchIntent = launchIntent;
        }
    }

    @PluginMethod
    public void openChooser(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL is required");
            return;
        }

        final String finalUrl = url.trim();
        Log.d(TAG, "Opening chooser for URL: " + finalUrl);
        getActivity().runOnUiThread(() -> presentChooser(call, finalUrl));
    }

    /** Discover the apps that can open the link and let the user choose one. */
    private void presentChooser(PluginCall call, String finalUrl) {
        try {
            List<AppOption> options = discoverHandlers(finalUrl);
            Log.d(TAG, "Total apps found: " + options.size());

            // Nothing discovered (package visibility restricted, no browser, ...):
            // let the system resolve the link the normal way.
            if (options.isEmpty()) {
                openWithSystem(finalUrl);
                resolveCall(call, 0);
                return;
            }

            // Exactly one handler: skip the dialog and open it straight away.
            if (options.size() == 1) {
                launchOption(options.get(0), finalUrl);
                resolveCall(call, 1);
                return;
            }

            // Multiple handlers: let the user pick (YouTube app vs ReVanced vs
            // RXC vs browser, RTP app vs browser, ...).
            new AlertDialog.Builder(getActivity())
                .setTitle("Abrir com…")
                .setAdapter(buildAdapter(options),
                    (dialog, which) -> launchOption(options.get(which), finalUrl))
                .setNegativeButton("Cancelar", null)
                .show();

            resolveCall(call, options.size());
        } catch (Exception e) {
            Log.e(TAG, "Error building chooser", e);
            call.reject("Could not open chooser: " + e.getMessage(), e);
        }
    }

    /**
     * Build the ordered list of apps able to open the link. Every app is paired
     * with the exact intent (scheme) it was discovered with so it can be launched
     * with a URI it actually handles.
     */
    private List<AppOption> discoverHandlers(String finalUrl) {
        PackageManager pm = getActivity().getPackageManager();
        String selfPkg = getContext().getPackageName();
        // Keep insertion order: YouTube-native apps first, then web handlers.
        Map<String, AppOption> appMap = new LinkedHashMap<>();

        for (Intent probe : buildProbes(finalUrl)) {
            for (ResolveInfo ri : pm.queryIntentActivities(probe, 0)) {
                if (ri.activityInfo == null
                        || ri.activityInfo.packageName == null
                        || ri.activityInfo.packageName.equals(selfPkg)
                        || appMap.containsKey(ri.activityInfo.packageName)) {
                    continue;
                }
                String pkg = ri.activityInfo.packageName;
                Intent launch = new Intent(Intent.ACTION_VIEW, probe.getData());
                launch.setPackage(pkg);
                appMap.put(pkg, new AppOption(pkg, ri.loadLabel(pm).toString(), ri.loadIcon(pm), launch));
                Log.d(TAG, "Found app: " + pkg + " via " + probe.getData());
            }
        }
        return new ArrayList<>(appMap.values());
    }

    /**
     * Probe intents in preference order. For YouTube links we also probe the
     * app schemes so YouTube-compatible apps (official, ReVanced, RXC, NewPipe,
     * ...) show up; every link is finally probed as a plain web URL so browsers
     * and host-claiming apps (RTP, SIC, TVI, ...) are included too.
     */
    private List<Intent> buildProbes(String finalUrl) {
        List<Intent> probes = new ArrayList<>();
        boolean isYoutube = finalUrl.contains("youtube.com") || finalUrl.contains("youtu.be");
        if (isYoutube) {
            String path = finalUrl
                .replaceFirst("https?://(?:www\\.|m\\.)?youtube\\.com/?", "")
                .replaceFirst("https?://youtu\\.be/?", "");
            probes.add(new Intent(Intent.ACTION_VIEW, Uri.parse("vnd.youtube://" + path)));
            probes.add(new Intent(Intent.ACTION_VIEW, Uri.parse("youtube://" + path)));
        }
        probes.add(new Intent(Intent.ACTION_VIEW, Uri.parse(finalUrl)));
        return probes;
    }

    /** Row adapter that shows each app's real icon and label. */
    private ArrayAdapter<AppOption> buildAdapter(List<AppOption> options) {
        return new ArrayAdapter<AppOption>(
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
                if (opt != null) {
                    text.setText(opt.label);
                    text.setCompoundDrawablesRelativeWithIntrinsicBounds(opt.icon, null, null, null);
                    text.setCompoundDrawablePadding(40);
                    text.setPadding(40, 30, 40, 30);
                    text.setTextSize(16);
                }
                return view;
            }
        };
    }

    /** Launch a chosen app, degrading gracefully if its preferred scheme fails. */
    private void launchOption(AppOption opt, String fallbackUrl) {
        try {
            getActivity().startActivity(opt.launchIntent);
            return;
        } catch (Exception e) {
            Log.w(TAG, "Preferred launch failed for " + opt.packageName + ", retrying with https", e);
        }
        try {
            Intent https = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
            https.setPackage(opt.packageName);
            getActivity().startActivity(https);
            return;
        } catch (Exception e) {
            Log.w(TAG, "https launch failed for " + opt.packageName + ", falling back to system", e);
        }
        openWithSystem(fallbackUrl);
    }

    /** Open the link with whatever the system decides (always available). */
    private void openWithSystem(String url) {
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            Log.e(TAG, "System launch failed for " + url, e);
        }
    }

    private void resolveCall(PluginCall call, int appsFound) {
        JSObject ret = new JSObject();
        ret.put("success", true);
        ret.put("appsFound", appsFound);
        call.resolve(ret);
    }
}
