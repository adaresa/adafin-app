Pod::Spec.new do |s|
  s.name           = 'AdaFinFileAttributes'
  s.version        = '1.0.0'
  s.summary        = 'File attributes for AdaFin: backup exclusion of the offline chapter store'
  s.description    = 'Sets NSURLIsExcludedFromBackupKey, which expo-file-system does not expose.'
  s.author         = ''
  s.homepage       = 'https://github.com/adaresa/adafin-app'
  s.platforms      = { :ios => '15.1', :tvos => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
