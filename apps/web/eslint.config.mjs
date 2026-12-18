import tseslint from "typescript-eslint";
export default tseslint.config({files:["**/*.{ts,tsx}"],languageOptions:{parser:tseslint.parser},rules:{"no-unreachable":"error","no-constant-condition":"error"}},{ignores:["dist/**","node_modules/**"]});
