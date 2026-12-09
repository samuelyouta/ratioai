import UIKit

/// The Facebook SDK is linked for optional ad events. It expects
/// `application:didFinishLaunchingWithOptions:` even when auto-init is off.
/// Resolved at runtime so this file survives `cap sync` regenerating Package.swift.
public enum RatioAiFacebook {
    public static func applicationDidFinishLaunching(
        _ application: UIApplication,
        launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) {
        guard
            let cls = NSClassFromString("FBSDKApplicationDelegate") as? NSObject.Type,
            let shared = cls.perform(NSSelectorFromString("sharedInstance"))?.takeUnretainedValue() as? NSObject
        else { return }

        let selector = NSSelectorFromString("application:didFinishLaunchingWithOptions:")
        guard shared.responds(to: selector) else { return }
        _ = shared.perform(selector, with: application, with: launchOptions as NSDictionary?)
    }
}

public let isCapacitorApp = true
