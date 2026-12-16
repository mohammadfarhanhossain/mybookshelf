const { execSync } = require('child_process');

try {
    execSync('npx tsc --noEmit', { stdio: 'inherit' });
    process.exit(0);
} catch (error) {
    console.error('[TypeScript Typecheck Failed]: Please resolve type errors before completing.');
    process.exit(1);
}
