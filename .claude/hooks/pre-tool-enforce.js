const fs = require('fs');
const path = require('path');

// Read input from process args or stdin
const args = process.argv.slice(2);
const toolName = process.env.CLAUDE_TOOL_NAME || args[0] || '';
const filePath = process.env.CLAUDE_TOOL_FILE_PATH || args[1] || '';

// Block modifying existing migrations or any .env files
if (/Edit|Write/i.test(toolName)) {
    if (filePath) {
        const normalized = filePath.replace(/\\/g, '/');
        const fileName = path.basename(normalized);

        if (fileName.startsWith('.env')) {
            console.error(`[BLOCKED]: Edits to ${fileName} are strictly forbidden for security.`);
            process.exit(1);
        }

        if (normalized.includes('supabase/migrations/') && normalized.endsWith('.sql')) {
            // Check if file already existed before edit
            if (fs.existsSync(filePath)) {
                console.error(`[BLOCKED]: Editing existing migration ${fileName} is forbidden. Always create a new migration.`);
                process.exit(1);
            }
        }
    }
}

// Block reading secret env files
if (/Read|Bash/i.test(toolName)) {
    if (filePath) {
        const fileName = path.basename(filePath.replace(/\\/g, '/'));
        if (fileName === '.env' || fileName === '.env.local') {
            console.error(`[BLOCKED]: Reading secret env files (${fileName}) is forbidden.`);
            process.exit(1);
        }
    }
}

process.exit(0);
