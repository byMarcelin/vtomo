const { spawn } = require('node:child_process');
const path = require('node:path');
const env = {...process.env};
delete env.ELECTRON_RUN_AS_NODE;
// Electron is an interactive GUI. SW_HIDE can leave its native windows absent
// from Windows hit testing even though capturePage still renders their contents.
const proc = spawn(require('electron'), [path.resolve(__dirname, '..'), ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: false });
proc.on('exit', code => process.exit(code ?? 0));
