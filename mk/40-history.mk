# The page carries the DAO's past events in app/src/history.js and reads only what is newer, which
# public endpoints serve badly: run this before a release so the gap is small. The endpoint must
# keep old logs; HISTORY_RPC names one, else ETH_RPC_URL is used. It is never printed.
# The dev page is built again afterwards, where one was built before, so :3000 shows the new
# events. A rebuild that fails (no deploy logs, say) does not fail the history: the file is written.
HISTORY_RPC ?=
.PHONY: history history-check
history: tools ## Add the events since app/src/history.js was written
	@bash scripts/history.sh $(if $(HISTORY_RPC),--rpc $(HISTORY_RPC))
	@if [ -f app/dist/index.html ]; then \
	  $(MAKE) --no-print-directory dapp >/dev/null \
	    && echo "history: dev page rebuilt" \
	    || echo "history: the page did not rebuild; run 'make dapp' to see why"; \
	fi

history-check: tools ## Read the whole history again and compare it with app/src/history.js
	@bash scripts/history.sh --check $(if $(HISTORY_RPC),--rpc $(HISTORY_RPC))
