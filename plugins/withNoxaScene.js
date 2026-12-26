// Expo SDK 54 still generates a window in didFinishLaunching.
// Remove this compatibility plugin when adopting Expo's native scene support.
const { withAppDelegate, withInfoPlist, withPodfile } = require('expo/config-plugins');

const delegate = `
@objc(NoxaSceneDelegate)
final class NoxaSceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private var app: AppDelegate? { UIApplication.shared.delegate as? AppDelegate }

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
             options connection: UIScene.ConnectionOptions) {
    guard let scene = scene as? UIWindowScene, let app = app,
          let factory = app.reactNativeFactory else { return }
    let window = UIWindow(windowScene: scene)
    self.window = window
    app.window = window

    var options = app.pendingLaunchOptions ?? [:]
    app.pendingLaunchOptions = nil
    if let context = connection.urlContexts.first {
      options[.url] = context.url
      self.scene(scene, openURLContexts: connection.urlContexts)
    } else if let activity = connection.userActivities.first {
      options[.userActivityDictionary] = [
        UIApplication.LaunchOptionsKey.userActivityType.rawValue: activity.activityType,
        "UIApplicationLaunchOptionsUserActivityKey": activity
      ]
      self.scene(scene, continue: activity)
    }
    if let response = connection.notificationResponse {
      options[.remoteNotification] = response.notification.request.content.userInfo
    }
    factory.startReactNative(withModuleName: "main", in: window, launchOptions: options)
  }

  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    for context in contexts {
      var options: [UIApplication.OpenURLOptionsKey: Any] = [
        .openInPlace: context.options.openInPlace
      ]
      options[.sourceApplication] = context.options.sourceApplication
      options[.annotation] = context.options.annotation
      _ = app?.application(.shared, open: context.url, options: options)
    }
  }

  func scene(_ scene: UIScene, continue activity: NSUserActivity) {
    _ = app?.application(.shared, continue: activity, restorationHandler: { _ in })
  }

  func sceneDidBecomeActive(_ scene: UIScene) { app?.applicationDidBecomeActive(.shared) }
  func sceneWillResignActive(_ scene: UIScene) { app?.applicationWillResignActive(.shared) }
  func sceneWillEnterForeground(_ scene: UIScene) { app?.applicationWillEnterForeground(.shared) }
  func sceneDidEnterBackground(_ scene: UIScene) { app?.applicationDidEnterBackground(.shared) }
}
`;

module.exports = function withNoxaScene(config) {
  config = withInfoPlist(config, mod => {
    mod.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [{
          UISceneConfigurationName: 'NOXA',
          UISceneDelegateClassName: 'NoxaSceneDelegate',
        }],
      },
    };
    return mod;
  });

  config = withAppDelegate(config, mod => {
    const source = mod.modResults.contents;
    if (source.includes('@objc(NoxaSceneDelegate)')) return mod;
    const startup = /    window = UIWindow\(frame: UIScreen.main.bounds\)\s+factory\.startReactNative\([\s\S]*?launchOptions: launchOptions\)/;
    if (!startup.test(source) || !source.includes('var window: UIWindow?')) {
      throw new Error('Review iOS startup after the Expo template change');
    }
    mod.modResults.contents = source
      .replace('var window: UIWindow?', 'var window: UIWindow?\n  var pendingLaunchOptions: [UIApplication.LaunchOptionsKey: Any]?')
      .replace(startup, '    pendingLaunchOptions = launchOptions') + delegate;
    return mod;
  });

  // Xcode 27 rejects obsolete minimums on these resource-only bundles.
  return withPodfile(config, mod => {
    const marker = 'post_install do |installer|';
    const src = mod.modResults.contents;
    if (!src.includes(marker)) throw new Error('Missing CocoaPods post_install');
    if (!src.includes('# NOXA resource bundles')) {
      mod.modResults.contents = src.replace(marker, marker + `
    # NOXA resource bundles
    installer.pods_project.targets.each do |target|
      next unless %w[MapboxMaps-MapboxMapsResources RNSVG-RNSVGFilters SDWebImage-SDWebImage].include?(target.name)
      target.build_configurations.each do |cfg|
        key = 'IPHONEOS_DEPLOYMENT_TARGET'
        cfg.build_settings[key] = '15.1' if cfg.build_settings[key].to_f < 15.0
      end
    end`);
    }
    return mod;
  });
};
