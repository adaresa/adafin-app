Pod::Spec.new do |s|
  s.name           = 'PerfProbe'
  s.version        = '1.0.0'
  s.summary        = 'Process age, memory footprint and frame counts for the performance trace'
  s.description    = 'Reads the app process start time, its physical memory footprint, and counts display frames with CADisplayLink.'
  s.author         = ''
  s.homepage       = 'https://github.com/adaresa/adafin-app'
  s.platforms      = { :ios => '15.1', :tvos => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.frameworks = 'QuartzCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
