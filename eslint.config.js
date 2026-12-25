const { defineConfig } = require("eslint/config");
module.exports = defineConfig([
  require("eslint-config-expo/flat"),
  { ignores: ["android/**", "modules/**/build/**"] },
]);
