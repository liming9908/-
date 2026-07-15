// PalServerManager 推送到 GitHub (Node.js 版)
// 依赖：Node.js >= 18
// 用法：node push-to-github.js

const { execSync, spawnSync } = require('child_process');
const readline = require('readline');
const fs = require('fs');
const path = require('path');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((resolve) => rl.question(q, (a) => resolve(a.trim())));
const log = (m, c = '') => {
  const colors = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', gray: '\x1b[90m', reset: '\x1b[0m' };
  console.log((colors[c] || '') + m + colors.reset);
};
const run = (cmd, opts = {}) => {
  try {
    return execSync(cmd, { stdio: 'inherit', encoding: 'utf8', ...opts });
  } catch (e) {
    log('Command failed: ' + cmd, 'red');
    throw e;
  }
};

(async () => {
  log('\n===== PalServerManager Push to GitHub =====\n', 'cyan');
  log('Before you continue, create an EMPTY repo on GitHub:', 'yellow');
  log('  1. Open https://github.com/new');
  log('  2. Repository name: PalServerManager');
  log('  3. DO NOT check Add a README / .gitignore / license');
  log('  4. Click Create repository');
  log('  5. Copy the HTTPS URL (looks like https://github.com/USER/PalServerManager.git)\n');

  const name = await ask('GitHub username: ');
  const email = await ask('GitHub email: ');
  let url = await ask('Repo URL: ');

  if (!name || !email || !url) {
    log('Missing input. Aborting.', 'red');
    process.exit(1);
  }
  // 接受带或不带 .git 后缀，自动规范化
  if (!/^https?:\/\/github\.com\/[^/\s]+\/[^/\s]+(\.git)?\/?$/.test(url)) {
    log('Invalid GitHub URL. Examples of valid input:', 'red');
    log('  https://github.com/USER/PalServerManager', 'gray');
    log('  https://github.com/USER/PalServerManager.git', 'gray');
    process.exit(1);
  }
  // 规范化：去掉末尾 /，确保以 .git 结尾
  url = url.replace(/\/+$/, '');
  if (!url.endsWith('.git')) url += '.git';

  process.chdir(__dirname);

  try {
    log('\n[1/6] git init...', 'yellow');
    if (fs.existsSync('.git')) {
      log('  Already a git repo, skipping', 'gray');
    } else {
      run('git init');
    }

    log('\n[2/6] set local user.name / user.email...', 'yellow');
    run(`git config --local user.name "${name}"`);
    run(`git config --local user.email "${email}"`);
    log(`  OK -> ${name} <${email}>`, 'gray');

    log('\n[3/6] git add .', 'yellow');
    run('git add .');
    const staged = execSync('git diff --cached --name-only', { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    log(`  ${staged.length} files staged`, 'gray');

    log('\n[4/6] git commit...', 'yellow');
    if (staged.length > 0) {
      run('git commit -m "feat: initial commit - PalServerManager v1.0"');
    } else {
      try {
        const lastCommit = execSync('git log -1 --oneline', { encoding: 'utf8' }).trim();
        log(`  No new files to commit, using existing commit: ${lastCommit}`, 'gray');
      } catch {
        log('  No files to commit and no existing commit found!', 'red');
        process.exit(1);
      }
    }

    log('\n[5/6] set main branch + remote origin...', 'yellow');
    run('git branch -M main');
    try {
      execSync('git remote remove origin', { stdio: 'pipe' });
      log('  removed existing origin', 'gray');
    } catch {}
    run(`git remote add origin "${url}"`);
    log(`  OK -> origin = ${url}`, 'gray');

    log('\n[6/6] git push -u origin main...', 'yellow');
    log('  If prompted, login via browser popup OR use Personal Access Token as password', 'gray');
    run('git push -u origin main');

    log('\n===== Done! =====', 'green');
    const webUrl = url.replace(/\.git$/, '');
    log(`\nYour repository: ${webUrl}`, 'cyan');
    log(`Add a description on GitHub: ${webUrl}/settings`, 'gray');
  } catch (e) {
    log('\n===== Push failed =====', 'red');
    log('Common fixes:', 'yellow');
    log('  1. Wrong URL -> verify at https://github.com/' + name + '?tab=repositories', 'gray');
    log('  2. Auth failed -> generate Personal Access Token at https://github.com/settings/tokens', 'gray');
    log('  3. Permission denied -> make sure you are the repo owner', 'gray');
    log('  4. Use SSH instead: git remote set-url origin git@github.com:USER/PalServerManager.git', 'gray');
    process.exit(1);
  }

  rl.close();
})();
