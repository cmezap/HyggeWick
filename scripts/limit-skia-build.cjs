const fs = require('node:fs');
const path = require('node:path');

// Gradle's worker limit does not cap the compiler jobs launched by Ninja.
// Apply only in the Android dev client's isolated EAS checkout.
if (process.env.EAS_BUILD_PLATFORM === 'android' && process.env.APP_VARIANT === 'hyggewick_devs') {
  const file = path.resolve(__dirname, '../node_modules/@shopify/react-native-skia/android/CMakeLists.txt');
  const cmake = fs.readFileSync(file, 'utf8');
  if (!cmake.includes('hyggewick_skia_compile')) {
    if (!/set\s*\(PACKAGE_NAME\s+"rnskia"\)/.test(cmake)) {
      throw new Error('Revisar el nombre del objetivo CMake de Skia antes de limitar su compilación.');
    }
    fs.appendFileSync(file, `
if(CMAKE_BUILD_TYPE STREQUAL "Debug" AND CMAKE_GENERATOR MATCHES "Ninja")
  set_property(GLOBAL APPEND PROPERTY JOB_POOLS hyggewick_skia_compile=1)
  set_property(TARGET rnskia PROPERTY JOB_POOL_COMPILE hyggewick_skia_compile)
  target_compile_options(rnskia PRIVATE -gline-tables-only)
  message(STATUS "HyggeWick: Skia Debug, one C++ compiler per Ninja build")
endif()
`);
  }
  console.log('HyggeWick: límite de compilación de Skia instalado para Android dev.');
}
