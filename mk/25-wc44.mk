# The Reown project ID a phone wallet is reached with (app/src/wc44). It is public, and the project's
# domain allowlist is what guards it, but it is not this repository's to publish: read from the
# environment, or from an untracked .envrc.local, and never written down here. With none the page
# is built with `none` and offers the wallets in the browser only, which app/values.mjs refuses off
# a dev chain.
WC_PROJECT_ID ?= $(or $(WC44_REOWN_PROJECT_ID),$(shell sed -n 's/^export WC44_REOWN_PROJECT_ID="\{0,1\}\([0-9a-f]\{32\}\)"\{0,1\}$$/\1/p' .envrc.local 2>/dev/null | head -n 1),none)

BUILD_FLAGS += --set WC_PROJECT_ID=$(WC_PROJECT_ID)
