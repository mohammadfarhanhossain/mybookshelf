const { execSync } = require('child_process');
const path = require('path');

const args = process.argv.slice(2);
const filePath = process.env.CLAUDE_TOOL_FILE_PATH || args[1] || '';

if (filePath && /\.(ts|tsx)$/.test(filePath)) {
    try {
        execSync(`npx eslint --fix "${filePath}"`, { stdio: 'inherit' });
    } catch {
        // Warning or lint reported
    }
}

process.exit(0);
