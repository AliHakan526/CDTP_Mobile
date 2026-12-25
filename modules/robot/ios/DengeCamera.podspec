Pod::Spec.new do |s|
  s.name = 'DengeCamera'
  s.version = '1.0.0'
  s.summary = 'On-device robot tracking for Denge'
  s.description = 'Local Expo module using AVFoundation and printed ArUco markers.'
  s.homepage = 'https://expo.dev'
  s.license = { :type => 'Private' }
  s.author = 'CDTP'
  s.source = { :path => '.' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.{swift,h,cpp}'
  s.public_header_files = 'DengeMarkers.h'
  s.frameworks = 'AVFoundation', 'CoreMedia', 'CoreVideo'
  s.libraries = 'c++'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    # Every pixel is visited 20 times a second, so optimise in debug builds as well.
    'OTHER_CPLUSPLUSFLAGS' => '$(inherited) -O2' }
end
