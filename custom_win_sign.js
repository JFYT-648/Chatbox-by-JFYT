/**
 * Custom Windows signing hook referenced by `win.signtoolOptions.sign` in
 * electron-builder.yml.
 *
 * The upstream repository references this path but the file only ever existed on
 * an unmerged release branch (commit 1629a9fc, which is not an ancestor of main),
 * so a package run from main fails in resolveFunction() before it can even decide
 * that there is no certificate to sign with. This restores the intended content.
 *
 * Signing is opt-in: without SM_API_KEY the hook prints a notice and returns, so
 * the installer is produced unsigned rather than the build failing. To sign, set
 * SM_API_KEY and SM_KEYPAIR_NAME for an SSL.com eSigner keypair.
 */
const { execSync } = require('node:child_process')

exports.default = async (configuration) => {
  if (!process.env.SM_API_KEY) {
    console.info('Skip signing because SM_API_KEY and SM_KEYPAIR_NAME are not configured')
    return
  }

  if (!configuration.path) {
    throw new Error('Path of application is not found')
  }

  execSync(`smctl sign --keypair-alias="${process.env.SM_KEYPAIR_NAME}" --input "${String(configuration.path)}"`, {
    stdio: 'inherit',
  })
}
