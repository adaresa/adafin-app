Pod::Spec.new do |s|
  s.name           = 'TvLink'
  s.version        = '1.0.0'
  s.summary        = 'Finds Android TVs and connects to their remote service'
  s.description    = 'Bonjour discovery and TLS connections with a client certificate, for opening Adafin on a TV'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4', :tvos => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.frameworks = 'Network', 'Security'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
