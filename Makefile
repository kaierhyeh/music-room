SHELL := /bin/bash

.PHONY: help deps up up-backend docker-up down docker-down seed web test test-backend test-integration e2e test-app clean fclean re
.DEFAULT_GOAL := help

M := $(MAKE) --no-print-directory -C musicroom-backend

# ========================================================
# Pure-Bash UI Helpers (runtime TTY + NO_COLOR aware, zero external deps)
#   - print_banner "<title>"           : visually centered rounded box (wc -L)
#   - draw_bar <cur> <total> "<label>" [extra]
#     Staged coloring: 0-32% red -> 33-65% yellow -> 66-99% cyan -> 100% green
#   - edit_env_file "<prompt>"         : uses `code --wait` if VS Code exists,
#                                        else prompts "Is musicroom-backend/.env ready? [Y/n]"
# ========================================================
define UI_INIT
if [ -t 1 ] && [ -z "$${NO_COLOR:-}" ]; then \
	is_tty=1; \
	RESET_LINE='\033[2K\r'; HIDE_CUR='\033[?25l'; SHOW_CUR='\033[?25h'; \
	BOLD='\033[1m'; DIM='\033[2m'; RED='\033[1;31m'; YELLOW='\033[1;33m'; \
	GREEN='\033[1;32m'; CYAN='\033[1;36m'; BLUE='\033[1;34m'; NC='\033[0m'; \
else \
	is_tty=0; \
	RESET_LINE=''; HIDE_CUR=''; SHOW_CUR=''; \
	BOLD=''; DIM=''; RED=''; YELLOW=''; GREEN=''; CYAN=''; BLUE=''; NC=''; \
fi; \
print_banner() { \
	local text="$$1" inner=60 w left right; \
	w=$$(printf '%s' "$$text" | wc -L 2>/dev/null || printf '%s' "$${#text}"); \
	left=$$(( (inner - w) / 2 )); [ "$$left" -lt 0 ] && left=0; \
	right=$$(( inner - w - left )); [ "$$right" -lt 0 ] && right=0; \
	printf "\n$${CYAN}╭────────────────────────────────────────────────────────────╮$${NC}\n"; \
	printf "$${CYAN}│$${NC}%*s$${BOLD}%s$${NC}%*s$${CYAN}│$${NC}\n" "$$left" "" "$$text" "$$right" ""; \
	printf "$${CYAN}╰────────────────────────────────────────────────────────────╯$${NC}\n"; \
};
endef

define UI_HELPERS
$(UI_INIT) \
_restore_cur() { [ "$$is_tty" = "1" ] && printf "$$SHOW_CUR"; }; \
draw_bar() { \
	local cur=$$1 total=$$2 label="$$3" extra="$${4:-}"; \
	local width=20; \
	[ "$$total" -le 0 ] && total=1; \
	local pct=$$(( cur * 100 / total )); \
	local filled=$$(( cur * width / total )); \
	local empty=$$(( width - filled )); \
	local full="━━━━━━━━━━━━━━━━━━━━"; \
	local blank="────────────────────"; \
	local bar_done="$${full:0:filled}" bar_rest="$${blank:0:empty}"; \
	if [ "$$empty" -gt 0 ] && [ "$$filled" -gt 0 ]; then \
		bar_done="$${full:0:filled-1}╸"; \
	fi; \
	local color icon="→"; \
	if [ "$$pct" -ge 100 ]; then \
		color="$$GREEN"; icon="✔"; \
	elif [ "$$pct" -ge 66 ]; then \
		color="$$CYAN"; \
	elif [ "$$pct" -ge 33 ]; then \
		color="$$YELLOW"; \
	else \
		color="$$RED"; \
	fi; \
	if [ "$$is_tty" = "1" ]; then \
		printf "$${RESET_LINE}  $${color}%s$${NC}  %-22s $${color}%s$${NC}$${DIM}%s$${NC} $${color}%3d%%$${NC} $${DIM}%s$${NC}" \
			"$$icon" "$$label" "$$bar_done" "$$bar_rest" "$$pct" "$$extra"; \
	elif [ "$$cur" -ge "$$total" ]; then \
		printf "  %s  %-22s %3d%% %s\n" "$$icon" "$$label" "$$pct" "$$extra"; \
	fi; \
}; \
run_quiet() { \
	local log; log=$$(mktemp); \
	if ! ( "$$@" ) >"$$log" 2>&1; then \
		_restore_cur; \
		printf "\n  $${RED}✖  Command failed:$${NC} %s\n$${DIM}--- error output ---$${NC}\n" "$$*"; \
		cat "$$log"; \
		printf "$${DIM}--------------------$${NC}\n"; \
		rm -f "$$log"; \
		return 1; \
	fi; \
	rm -f "$$log"; \
}; \
edit_env_file() { \
	local reason="$$1" env_file="musicroom-backend/.env"; \
	if command -v code >/dev/null 2>&1; then \
		printf "  $${CYAN}→$${NC}  📝 %s\n" "$$reason"; \
		printf "     $${DIM}Opening %s in VS Code — save and close the tab to continue...$${NC}\n" "$$env_file"; \
		code --wait "$$env_file"; \
	else \
		printf "  $${YELLOW}→$${NC}  📝 %s\n" "$$reason"; \
		printf "     $${DIM}Please edit %s in your editor, then confirm below.$${NC}\n" "$$env_file"; \
		local ans=""; \
		read -r -p "  Is musicroom-backend/.env ready? [Y/n] " ans; \
		case "$$ans" in \
			[nN]|[nN][oO]) \
				printf "  $${YELLOW}→$${NC}  Paused. Re-run 'make up' once %s is configured.\n" "$$env_file"; \
				return 1 ;; \
		esac; \
	fi; \
}; \
ngrok_configured() { \
	local env_file="musicroom-backend/.env" tok dom; \
	tok=$$(grep -E '^NGROK_AUTHTOKEN=' "$$env_file" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d "\"' \r"); \
	dom=$$(grep -E '^NGROK_DOMAIN=' "$$env_file" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d "\"' \r"); \
	[ -n "$$tok" ] && [ "$$tok" != "<AUTHTOKEN>" ] && [ -n "$$dom" ] && [ "$$dom" != "?.ngrok-free.dev" ]; \
};
endef

# ========================================================
# Stack & Development
# ========================================================

##@ Stack & Development

up: ## One-command full stack (auto .env + Docker + seed + Phone or Web)
	@$(UI_HELPERS) \
	print_banner "🎵  MusicRoom — Launching Stack"; \
	env_file="musicroom-backend/.env"; \
	if [ ! -f "$$env_file" ]; then \
		cp musicroom-backend/.env.example "$$env_file"; \
		if [ -t 0 ] && [ -t 1 ]; then \
			edit_env_file "Created $$env_file from .env.example." || exit 1; \
		fi; \
	fi; \
	mode="web"; \
	if [ -t 0 ] && [ -t 1 ]; then \
		ans=""; \
		printf "\n"; \
		read -r -p "  📱 Start for physical phone via Expo Go (Android / iOS, requires ngrok)? [Y/n] " ans; \
		case "$$ans" in \
			[nN]|[nN][oO]) mode="web" ;; \
			*) mode="phone" ;; \
		esac; \
	fi; \
	if [ "$$mode" = "phone" ] && ! ngrok_configured; then \
		if [ -t 0 ] && [ -t 1 ]; then \
			edit_env_file "Phone mode needs NGROK_AUTHTOKEN & NGROK_DOMAIN in $$env_file." || exit 1; \
		fi; \
		if ! ngrok_configured; then \
			printf "  $${RED}✖  NGROK_AUTHTOKEN and NGROK_DOMAIN are still unset in %s.$${NC}\n" "$$env_file"; \
			printf "     $${DIM}Set them in %s (free at https://ngrok.com) or re-run 'make up' and choose 'n' for local Web.$${NC}\n" "$$env_file"; \
			exit 1; \
		fi; \
	fi; \
	printf "\n"; \
	[ "$$is_tty" = "1" ] && trap '_restore_cur' EXIT INT TERM && printf "$$HIDE_CUR"; \
	draw_bar 0 4 "Bootstrapping stack" "(starting Docker backend containers)"; \
	run_quiet bash -c 'cd musicroom-backend && docker compose up -d --build'; \
	draw_bar 1 4 "Bootstrapping stack" "(waiting for API /health on :8080)"; \
	ok=0; \
	for _ in $$(seq 1 60); do \
		if curl -sf http://localhost:8080/health >/dev/null 2>&1; then ok=1; break; fi; \
		sleep 1; \
	done; \
	if [ "$$ok" -ne 1 ]; then \
		_restore_cur; \
		printf "\n  $${RED}✖  API did not become healthy within 60s.$${NC}\n"; \
		(cd musicroom-backend && docker compose logs --tail=30 app) || true; \
		exit 1; \
	fi; \
	draw_bar 2 4 "Bootstrapping stack" "(seeding demo dataset)"; \
	run_quiet $(M) seed; \
	draw_bar 3 4 "Bootstrapping stack" "(checking musicroom-app/node_modules)"; \
	if [ ! -d musicroom-app/node_modules ]; then \
		run_quiet npm --prefix musicroom-app install --no-audit --no-fund; \
	fi; \
	draw_bar 4 4 "Bootstrapping stack" "(backend, seed & deps ready)"; \
	_restore_cur; \
	[ "$$is_tty" = "1" ] && printf "\n" || true; \
	trap - EXIT INT TERM; \
	if [ "$$mode" = "phone" ]; then \
		ngrok_log="/tmp/musicroom-ngrok.log"; \
		printf "\n  $${CYAN}→$${NC}  🔌 Starting ngrok HTTPS tunnel in background ($${DIM}%s$${NC})...\n" "$$ngrok_log"; \
		./musicroom-backend/scripts/start-ngrok.sh >"$$ngrok_log" 2>&1 & \
		ngrok_pid=$$!; \
		trap 'printf "\n  $${YELLOW}→$${NC}  🛑 Stopping ngrok tunnel...\n"; kill "$$ngrok_pid" 2>/dev/null || true; wait "$$ngrok_pid" 2>/dev/null || true' EXIT INT TERM; \
		sleep 2; \
		if ! kill -0 "$$ngrok_pid" 2>/dev/null; then \
			printf "  $${RED}✖  ngrok exited unexpectedly:$${NC}\n"; \
			cat "$$ngrok_log"; \
			exit 1; \
		fi; \
		printf "  $${GREEN}✔$${NC}  $${BOLD}Phone stack ready:$${NC}\n"; \
		printf "     $${CYAN}Swagger UI$${NC}   http://localhost:8080/swagger/index.html\n"; \
		printf "     $${CYAN}MailHog$${NC}      http://localhost:8025\n"; \
		printf "     $${CYAN}Adminer$${NC}      http://localhost:8090\n"; \
		printf "     $${DIM}Demo login: alice@musicroom.local / Password123!$${NC}\n"; \
		printf "     $${DIM}Press Ctrl+C to stop Expo & ngrok; run 'make down' to stop backend containers.$${NC}\n\n"; \
		(cd musicroom-app && ./scripts/start-cf-tunnel.sh); \
	else \
		printf "\n  $${GREEN}✔$${NC}  $${BOLD}Local Web stack ready:$${NC}\n"; \
		printf "     $${CYAN}Web Client$${NC}   http://localhost:8081\n"; \
		printf "     $${CYAN}Backend API$${NC}  http://localhost:8080/health\n"; \
		printf "     $${CYAN}Swagger UI$${NC}   http://localhost:8080/swagger/index.html\n"; \
		printf "     $${CYAN}MailHog$${NC}      http://localhost:8025\n"; \
		printf "     $${CYAN}Adminer$${NC}      http://localhost:8090\n"; \
		printf "     $${DIM}Demo login: alice@musicroom.local / Password123!$${NC}\n"; \
		printf "     $${DIM}Press Ctrl+C to stop Web; run 'make down' to stop backend containers.$${NC}\n\n"; \
		npm --prefix musicroom-app run web; \
	fi

up-backend: ## Start backend Docker stack only in foreground (for logs / make e2e)
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🚀 Starting MusicRoom backend stack only (Postgres, API, MailHog, Adminer)...\n"
	@$(M) up

docker-up: up-backend

down: ## Stop backend containers (preserves database data)
	@$(UI_INIT) printf "  $${YELLOW}→$${NC}  🛑 Stopping backend containers (preserving pgdata)...\n"
	@$(M) down
	@$(UI_INIT) printf "  $${GREEN}✔$${NC}  Backend containers stopped\n"

docker-down: down

deps: ## Install backend (Go) and app (npm) dependencies
	@$(UI_HELPERS) \
	[ "$$is_tty" = "1" ] && trap '_restore_cur' EXIT INT TERM && printf "$$HIDE_CUR"; \
	draw_bar 0 2 "Installing deps" "(downloading Go modules)"; \
	run_quiet $(M) deps; \
	draw_bar 1 2 "Installing deps" "(installing npm packages)"; \
	run_quiet npm --prefix musicroom-app install --no-audit --no-fund; \
	draw_bar 2 2 "Installing deps" "(Go + npm ready)"; \
	_restore_cur; \
	[ "$$is_tty" = "1" ] && printf "\n" || true

seed: ## Load demo dataset into running backend
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🌱 Seeding demo dataset...\n"
	@$(M) seed
	@$(UI_INIT) printf "  $${GREEN}✔$${NC}  Demo dataset loaded\n"

web: ## Start Expo Responsive Web client only on http://localhost:8081
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🌐 Starting Expo Responsive Web on http://localhost:8081...\n"
	@npm --prefix musicroom-app run web

# ========================================================
# Testing
# ========================================================

##@ Testing

test: ## Run backend Go unit tests + app Jest tests
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🧪 [1/2] Running Go backend unit tests...\n"
	@$(M) test
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🧪 [2/2] Running Expo app Jest suite...\n"
	@npm --prefix musicroom-app test -- --watchAll=false
	@$(UI_INIT) printf "  $${GREEN}✔$${NC}  All backend unit tests and app tests passed\n"

test-backend: ## Run Go unit tests only
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🧪 Running Go backend unit tests...\n"
	@$(M) test
	@$(UI_INIT) printf "  $${GREEN}✔$${NC}  Backend unit tests passed\n"

test-app: ## Run Expo app Jest test suite only
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🧪 Running Expo app Jest suite...\n"
	@npm --prefix musicroom-app test -- --watchAll=false
	@$(UI_INIT) printf "  $${GREEN}✔$${NC}  App Jest suite passed\n"

test-integration: ## Run backend DB integration tests (stack must be up)
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🧪 Running backend DB integration tests...\n"
	@$(M) test-integration
	@$(UI_INIT) printf "  $${GREEN}✔$${NC}  Integration tests passed\n"

e2e: ## Run backend E2E suite against the running stack
	@$(UI_INIT) printf "  $${CYAN}→$${NC}  🧪 Running backend E2E suite...\n"
	@$(M) e2e
	@$(UI_INIT) printf "  $${GREEN}✔$${NC}  E2E suite passed\n"

# ========================================================
# Cleanup & Reset
# ========================================================

##@ Cleanup & Reset

clean: ## Stop containers + remove backend bin/ & app caches
	@$(UI_HELPERS) \
	[ "$$is_tty" = "1" ] && trap '_restore_cur' EXIT INT TERM && printf "$$HIDE_CUR"; \
	draw_bar 0 3 "Cleaning workspace" "(stopping Docker containers)"; \
	(cd musicroom-backend && docker compose down --remove-orphans) >/dev/null 2>&1 || true; \
	draw_bar 1 3 "Cleaning workspace" "(removing backend bin/)"; \
	rm -rf musicroom-backend/bin; \
	draw_bar 2 3 "Cleaning workspace" "(removing app caches)"; \
	rm -rf musicroom-app/.expo musicroom-app/dist musicroom-app/web-build; \
	draw_bar 3 3 "Cleaning workspace" "(clean complete)"; \
	_restore_cur; \
	[ "$$is_tty" = "1" ] && printf "\n" || true

fclean: ## Full reset: containers, DB volume, image, node_modules, .tools/
	@$(UI_HELPERS) \
	[ "$$is_tty" = "1" ] && trap '_restore_cur' EXIT INT TERM && printf "$$HIDE_CUR"; \
	draw_bar 0 4 "Full reset" "(wiping Docker stack & pgdata)"; \
	(cd musicroom-backend && docker compose down -v --remove-orphans --rmi local) >/dev/null 2>&1 || true; \
	draw_bar 1 4 "Full reset" "(removing backend bin/ & app caches)"; \
	rm -rf musicroom-backend/bin musicroom-app/.expo musicroom-app/dist musicroom-app/web-build; \
	draw_bar 2 4 "Full reset" "(removing musicroom-app/node_modules)"; \
	rm -rf musicroom-app/node_modules; \
	draw_bar 3 4 "Full reset" "(removing .tools/)"; \
	rm -rf .tools; \
	draw_bar 4 4 "Full reset" "(full reset complete, .env kept)"; \
	_restore_cur; \
	[ "$$is_tty" = "1" ] && printf "\n" || true

re: ## Run fclean followed by up for a fresh full-stack rebuild
	@$(MAKE) --no-print-directory fclean
	@$(MAKE) --no-print-directory up

# ========================================================
# Help
# ========================================================

##@ Help

help: ## Show available root commands
	@$(UI_INIT) \
	print_banner "🎵  MusicRoom — Monorepo CLI"; \
	awk -v b="$$BOLD" -v bl="$$BLUE" -v c="$$CYAN" -v nc="$$NC" \
		'BEGIN {FS = ":.*## "} \
		/^##@ / { printf "\n%s%s%s%s\n", b, bl, substr($$0, 5), nc } \
		/^[a-zA-Z0-9_-]+:.*## / { printf "  %smake %-18s%s %s\n", c, $$1, nc, $$2 }' $(MAKEFILE_LIST); \
	printf "\n$${DIM}Tip: run clean/fclean inside musicroom-backend/ to reset backend only.$${NC}\n\n"
