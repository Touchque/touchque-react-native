# The iOS half of @touchque/react-native. The Touchque iOS SDK itself is the Touchque pod (its Bridge subspec does
# the work). Add it to your Podfile from its git tag, next to this pod:
#   pod 'Touchque', :git => 'https://github.com/Touchque/touchque-ios.git', :tag => '1.0.0'
# (the Expo config plugin adds that line for you).
require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name = 'touchque-react-native'
  s.version = package['version']
  s.summary = package['description']
  s.homepage = 'https://touchque.com'
  s.documentation_url = 'https://support.touchque.com/docs'
  s.license = { :type => package['license'], :file => 'LICENSE' }
  s.author = { 'Touchque' => 'developer@touchque.com' }
  s.source = { :git => 'https://github.com/Touchque/touchque-react-native.git', :tag => s.version.to_s }
  s.platforms = { :ios => '16.0' }
  s.swift_versions = ['5.9']
  s.source_files = 'ios/**/*.{h,m,mm,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.dependency 'Touchque/Bridge', '~> 1.0.0'

  if respond_to?(:install_modules_dependencies, true)
    install_modules_dependencies(s)
  else
    s.dependency 'React-Core'
  end
end
