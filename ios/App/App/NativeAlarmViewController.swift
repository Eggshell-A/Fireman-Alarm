import UIKit
import Capacitor

class NativeAlarmViewController: CAPBridgeViewController {
    override var preferredStatusBarStyle: UIStatusBarStyle {
        overrideUserInterfaceStyle == .dark ? .lightContent : .darkContent
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeAlarmPlugin())
    }

    func applyAppearance(_ theme: String) {
        let dark = theme == "dark"
        overrideUserInterfaceStyle = dark ? .dark : .light
        let background = dark ? UIColor(red: 17/255, green: 25/255, blue: 35/255, alpha: 1) : UIColor(red: 245/255, green: 243/255, blue: 240/255, alpha: 1)
        view.backgroundColor = background
        webView?.backgroundColor = background
        webView?.scrollView.backgroundColor = background
        setNeedsStatusBarAppearanceUpdate()
    }
}
