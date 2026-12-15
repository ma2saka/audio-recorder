export default [{
  files: ['src/**/*.js', 'tests/**/*.js'],
  rules: {
    'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    'no-unreachable': 'error',
    'no-constant-condition': 'error',
    'eqeqeq': 'error',
    'no-duplicate-imports': 'error',
  },
}];
