import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  {
    // les règles des groupes vivent hors de app/ (fichier partagé avec l'email du lundi) : relues aussi
    files: ['app/**/*.{ts,tsx}', 'supabase/functions/recap-groupes/{domaine,aliments}.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked, reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser, parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // les nombres dans les gabarits de texte sont voulus (« 3 fiches »)
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
);
