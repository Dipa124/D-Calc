// Puts dist/ on the gh-pages branch, without touching the working copy.
import { execFileSync } from 'node:child_process'
import { copyFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const index = join(process.cwd(), '.git', 'pages-index')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, GIT_INDEX_FILE: index } }).trim()
writeFileSync('dist/.nojekyll', '')
copyFileSync('vercel.json', 'dist/vercel.json')
rmSync(index, { force: true })
git('--work-tree=dist', 'add', '-A', '-f', '.')
const tree = git('write-tree')
rmSync(index, { force: true })
let parent = []
try {
  git('fetch', '-q', 'origin', 'gh-pages')
  parent = ['-p', git('rev-parse', 'FETCH_HEAD')]
} catch { /* First time: the branch does not exist yet. */ }
const commit = git('commit-tree', tree, ...parent, '-m', `Publish ${git('rev-parse', '--short', 'HEAD')}`)
git('push', '-q', 'origin', `${commit}:refs/heads/gh-pages`)
console.log(`published ${commit}`)
