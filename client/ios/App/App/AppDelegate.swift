import UIKit
import Capacitor
import WebKit
import FBSDKCoreKit
import AppTrackingTransparency

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Meta SDK — enables App Events + Aggregated Event Measurement for iOS 14+ App Install ads.
        ApplicationDelegate.shared.application(
            application,
            didFinishLaunchingWithOptions: launchOptions
        )
        Settings.shared.isAutoLogAppEventsEnabled = true
        Settings.shared.isAdvertiserIDCollectionEnabled = true
        // URLCache is process-local and safe here. Do not touch WKWebsiteDataStore
        // during launch — WebKit is still spawning the content process and
        // removeData on the default store crashes TestFlight first-open
        // (1.0.34 / Xcode 27.2). Cookies + localStorage stay (member session).
        URLCache.shared.removeAllCachedResponses()
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Activate Meta App Events for install / session measurement.
        AppEvents.shared.activateApp()
        requestTrackingAuthorizationIfNeeded()
        bustStaleWebCacheAfterFirstPaint()
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        if ApplicationDelegate.shared.application(app, open: url, options: options) {
            return true
        }
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    private let webCacheBustKey = "gv.webCacheBust.v103"

    /// Drop a WKWebView HTTP cache left by a previous install. Must run after
    /// Capacitor has a live WebView — not in didFinishLaunching.
    private func bustStaleWebCacheAfterFirstPaint() {
        guard !UserDefaults.standard.bool(forKey: webCacheBustKey) else { return }
        UserDefaults.standard.set(true, forKey: webCacheBustKey)
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) {
            let types: Set<String> = [
                WKWebsiteDataTypeDiskCache,
                WKWebsiteDataTypeMemoryCache,
            ]
            WKWebsiteDataStore.default().removeData(
                ofTypes: types,
                modifiedSince: Date.distantPast
            ) { }
        }
    }

    private func requestTrackingAuthorizationIfNeeded() {
        guard #available(iOS 14, *) else { return }
        // Delay slightly so ATT is not the first thing on cold launch.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            ATTrackingManager.requestTrackingAuthorization { status in
                Settings.shared.isAdvertiserTrackingEnabled = (status == .authorized)
            }
        }
    }

}
