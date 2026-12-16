SHELL := /bin/bash

.PHONY: help deps up docker-up down docker-down seed web test test-backend test-integration e2e test-app clean fclean re
.DEFAULT_GOAL := help

# ========================================================
# Colors & Formatting
# ========================================================
RESET_LINE := \033[2K\
BOLD       := \033[1m
DIM        := \033[2m
RED        := \033[1;31m
YELLOW     := \033[1;33m
GREEN      := \033[1;32m
CYAN       := \033[1;36m
BLUE       := \033[1;34m
NC         := \033[0m

# ========================================================
# Pure-Bash Real Step Progress Bar (zero external deps)
# Usage: step_bar <cur> <total> <msg> <color> <icon> <detail>
# ========================================================
define STEP_BAR
step_bar() { \
	local cur=$$1 total=$$2 msg=$$3 color=$$4 icon=$$5 detail=$$6; \
	local pct=$$(( cur * 100 / total )); \
	local filled=$$(( cur * 20 / total )); \
	local empty=$$(( 20 - filled )); \
	local full="████████████████████"; \
	local blank="░░░░░░░░░░░░░░░░░░░░"; \
	printf "$(RESET_LINE)$${color}→ $${icon}  %-22s [%s%s] %3d%%$(NC) $(DIM)%s$(NC)" \
		"$$msg" "$${full:0:filled}" "$${blank:0:empty}" "$$pct" "$$detail"; \
};
endef

M := $(MAKE) --no-print-directory -C musicroom-backend

# ========================================================
# Help
# ========================================================
help: ## Show available root commands
	@printf "\n$(CYAN)============================================================$(NC)\n"
	@printf "$(BOLD)$(GREEN)                    🎵  MusicRoom Makefile$(NC)\n"
	@printf "$(CYAN)============================================================$(NC)\n"
	@printf "\n$(BOLD)$(BLUE)Stack & Development$(NC)\n"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make deps"        "Install backend (Go) and app (npm) dependencies"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make up"          "Start backend stack (PostgreSQL, API, MailHog, Adminer)"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make down"        "Stop backend containers (preserves database data)"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make seed"        "Load demo dataset into running backend"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make web"         "Start Expo Responsive Web client on http://localhost:8081"
	@printf "\n$(BOLD)$(BLUE)Testing$(NC)\n"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make test"        "Run backend Go unit tests + app Jest tests"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make test-backend" "Run Go unit tests only"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make test-app"    "Run Expo app Jest test suite only"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make test-integration" "Run backend DB integration tests (stack must be up)"
	@printf "  $(CYAN)%-23s$(NC) %s\n" "make e2e"         "Run backend E2E suite against the running stack"
	@printf "\n$(BOLD)$(BLUE)Cleanup & Reset$(NC)\n"
	@printf "  $(YELLOW)%-23s$(NC) %s\n" "make clean"       "Stop containers + remove backend bin/ & app caches"
	@printf "  $(RED)%-23s$(NC) %s\n"    "make fclean"      "Full reset: containers, DB volume, image, node_modules, .tools/"
	@printf "  $(RED)%-23s$(NC) %s\n"    "make re"          "Run fclean followed by up for a fresh rebuild"
	@printf "\n$(DIM)Tip: run clean/fclean inside musicroom-backend/ to reset backend only.$(NC)\n\n"

# ========================================================
# Stack & Development
# ========================================================
deps: ## Install backend (Go) and app (npm) dependencies
	@$(STEP_BAR) \
	step_bar 0 2 "Installing deps" "$(BLUE)" "📦" "(starting)"; \
	$(M) deps >/dev/null; \
	step_bar 1 2 "Installing deps" "$(BLUE)" "📦" "(Go modules ready)"; \
	npm --prefix musicroom-app install --no-audit --no-fund >/dev/null; \
	step_bar 2 2 "Installing deps" "$(GREEN)" "✅" "(Go + npm ready)"; \
	printf "\n"

up: ## Start backend stack (PostgreSQL, API, MailHog, Adminer)
	@printf "$(CYAN)→ 🚀 Starting MusicRoom backend stack (Postgres, API, MailHog, Adminer)...$(NC)\n"
	@$(M) up

docker-up: up ## Alias for up

down: ## Stop backend containers (preserves database data)
	@printf "$(YELLOW)→ 🛑 Stopping backend containers (preserving pgdata)...$(NC)\n"
	@$(M) down
	@printf "$(GREEN)✅ Backend containers stopped.$(NC)\n"

docker-down: down ## Alias for down

seed: ## Load demo dataset into running backend
	@printf "$(CYAN)→ 🌱 Seeding demo dataset...$(NC)\n"
	@$(M) seed
	@printf "$(GREEN)✅ Demo dataset loaded.$(NC)\n"

web: ## Start Expo Responsive Web client on http://localhost:8081
	@printf "$(CYAN)→ 🌐 Starting Expo Responsive Web on http://localhost:8081...$(NC)\n"
	@npm --prefix musicroom-app run web

# ========================================================
# Testing
# ========================================================
test: ## Run backend unit tests and app Jest tests
	@printf "$(CYAN)→ 🧪 [1/2] Running Go backend unit tests...$(NC)\n"
	@$(M) test
	@printf "$(CYAN)→ 🧪 [2/2] Running Expo app Jest suite...$(NC)\n"
	@npm --prefix musicroom-app test -- --watchAll=false
	@printf "$(GREEN)✅ All backend unit tests and app tests passed.$(NC)\n"

test-backend: ## Run Go unit tests
	@printf "$(CYAN)→ 🧪 Running Go backend unit tests...$(NC)\n"
	@$(M) test
	@printf "$(GREEN)✅ Backend unit tests passed.$(NC)\n"

test-integration: ## Run backend DB integration tests (stack must be up)
	@printf "$(CYAN)→ 🧪 Running backend DB integration tests...$(NC)\n"
	@$(M) test-integration
	@printf "$(GREEN)✅ Integration tests passed.$(NC)\n"

e2e: ## Run backend E2E suite against the running stack
	@printf "$(CYAN)→ 🧪 Running backend E2E suite...$(NC)\n"
	@$(M) e2e
	@printf "$(GREEN)✅ E2E suite passed.$(NC)\n"

test-app: ## Run Expo app Jest test suite
	@printf "$(CYAN)→ 🧪 Running Expo app Jest suite...$(NC)\n"
	@npm --prefix musicroom-app test -- --watchAll=false
	@printf "$(GREEN)✅ App Jest suite passed.$(NC)\n"

# ========================================================
# Cleanup & Reset
# ========================================================
clean: ## Stop containers and clean backend bin/ + app caches (.expo, dist, web-build)
	@$(STEP_BAR) \
	step_bar 0 2 "Cleaning workspace" "$(YELLOW)" "🗑️" "(stopping containers & bin/)"; \
	$(M) clean >/dev/null; \
	step_bar 1 2 "Cleaning workspace" "$(YELLOW)" "🗑️" "(removing app caches)"; \
	rm -rf musicroom-app/.expo musicroom-app/dist musicroom-app/web-build; \
	step_bar 2 2 "Cleaning workspace" "$(GREEN)" "✅" "(clean complete)"; \
	printf "\n"

fclean: ## Full reset: wipe containers, DB volume, local image, app node_modules, and .tools/ (preserves .env)
	@$(STEP_BAR) \
	step_bar 0 3 "Full reset" "$(RED)" "🗑️" "(wiping Docker stack & pgdata)"; \
	$(M) fclean >/dev/null; \
	step_bar 1 3 "Full reset" "$(RED)" "🗑️" "(removing app caches & node_modules)"; \
	rm -rf musicroom-app/.expo musicroom-app/dist musicroom-app/web-build musicroom-app/node_modules; \
	step_bar 2 3 "Full reset" "$(RED)" "🗑️" "(removing .tools/)"; \
	rm -rf .tools; \
	step_bar 3 3 "Full reset" "$(GREEN)" "✅" "(full reset complete, .env kept)"; \
	printf "\n"

re: ## Run fclean followed by up for a fresh rebuild
	@$(MAKE) --no-print-directory fclean
	@$(MAKE) --no-print-directory up
