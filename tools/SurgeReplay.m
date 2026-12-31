// Simulator-only: execute a bundled local fixture in a nonpersistent WKWebView.
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#if !TARGET_OS_SIMULATOR
#error This isolated test host is only for iOS Simulator.
#endif
@interface Smoke : UIResponder <UIApplicationDelegate,UIWindowSceneDelegate,WKNavigationDelegate, WKScriptMessageHandler>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,strong) WKWebView *view;
@property(nonatomic,assign) BOOL finished;
@end
@implementation Smoke
-(void)save:(id)value {
 if(self.finished)return;
 self.finished=YES;
 NSURL *docs=[[[NSFileManager defaultManager] URLsForDirectory:NSDocumentDirectory inDomains:NSUserDomainMask] firstObject];
 NSData *data=[NSJSONSerialization dataWithJSONObject:value options:0 error:nil];
 [data writeToURL:[docs URLByAppendingPathComponent:@"report.json"] atomically:YES];
}
-(BOOL)application:(UIApplication*)application didFinishLaunchingWithOptions:(NSDictionary*)opts {
 return YES;
}
-(void)scene:(UIScene*)scene willConnectToSession:(UISceneSession*)session options:(UISceneConnectionOptions*)options {
 self.window=[[UIWindow alloc] initWithWindowScene:(UIWindowScene*)scene];
 WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
 cfg.websiteDataStore=[WKWebsiteDataStore nonPersistentDataStore];
 [cfg.userContentController addScriptMessageHandler:self name:@"fixture"];
 cfg.mediaTypesRequiringUserActionForPlayback=WKAudiovisualMediaTypeAll;
 self.view=[[WKWebView alloc] initWithFrame:CGRectZero configuration:cfg];
 self.view.navigationDelegate=self;
 self.window.rootViewController=[UIViewController new];
 self.window.rootViewController.view=self.view;
 [self.window makeKeyAndVisible];
 [self.view loadHTMLString:@"<!doctype html><meta http-equiv='Content-Security-Policy' content=\"default-src 'none';connect-src 'none';media-src 'none';object-src 'none';frame-src 'none'\"><title>Offline harness</title>" baseURL:nil];
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,20*NSEC_PER_SEC),dispatch_get_main_queue(),^{[self save:@{@"error":@"timeout"}];});
}
-(void)webView:(WKWebView*)view didFinishNavigation:(WKNavigation*)nav {
 NSURL *url=[NSBundle.mainBundle URLForResource:@"probe" withExtension:@"js"];
 NSString *src=[NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:nil];
 [view evaluateJavaScript:src completionHandler:^(id value,NSError *error) {
  if(error)[self save:@{@"error":error.localizedDescription?:@"JS error",@"reason":error.userInfo[@"WKJavaScriptExceptionMessage"]?:@"unknown"}];
 }];
}
-(void)userContentController:(WKUserContentController*)controller didReceiveScriptMessage:(WKScriptMessage*)message {
 if([message.name isEqualToString:@"fixture"] && message.frameInfo.isMainFrame)[self save:message.body];
}
-(void)webViewWebContentProcessDidTerminate:(WKWebView *)webView { [self save:@{@"error":@"terminated"}]; }
@end
int main(int argc,char **argv) { @autoreleasepool { return UIApplicationMain(argc,argv,nil,NSStringFromClass(Smoke.class)); } }
