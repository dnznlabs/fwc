.PHONY: help
.DEFAULT_GOAL := help

help: ## List commands
	@awk -F ':+[^#]*## ' '/^[a-zA-Z0-9_-]+:+[^#]*## /{printf "  make %-12s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

include $(sort $(wildcard mk/*.mk))
