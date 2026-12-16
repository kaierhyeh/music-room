# ==============================================================================
# CLI UI STYLE CONTRACT (Synced with ~/templates/Makefile)
# ==============================================================================
# 1. Header Banner  : Visually centered rounded box (`╭─╮╰─╯`) via `wc -L`.
# 2. Per-Step Lines : Each step gets its own persistent status line:
#                     `  <icon>  <label (-22s)>  <20-col thin bar ━/╸/─>  <pct>  <elapsed>`
# 3. Icons & Colors : Running -> rotating Braille spinner (⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏)
#                     Success -> bright green ✔   |   Failure -> bright red ✖
#                     Staged bar colors: 0-32% red -> 33-65% yellow -> 66-99% cyan -> 100% green
# 4. Honesty & Deps : Pure Bash only (zero Python/tqdm deps, zero fake sleeps).
#                     - Unknown-% commands -> `run_step_bar` (real-time asymptotic staged-color
#                       bar capped at 95% via `95*t/(t+est)` until exit 0 snaps to 100% green).
#                     - Countable loops    -> `draw_bar cur total` (exact % + staged colors).
#                     - Quiet on success; dump full captured log on failure.
# 5. TTY / CI Safe  : Runtime `[ -t 1 ] && [ -z "$NO_COLOR" ]` + cursor restore trap.
# ==============================================================================

SHELL := /bin/bash

.PHONY: help deps up up-backend docker-up down docker-down seed web test test-backend test-integration e2e test-app clean fclean re
.DEFAULT_GOAL := help

M := $(MAKE) --no-print-directory -C musicroom-backend

# ========================================================
# Pure-Bash UI Helpers (runtime TTY + NO_COLOR aware, zero external deps)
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
_now_ms() { date +%s%3N 2>/dev/null || echo $$(( $$(date +%s) * 1000 )); }; \
_fmt_elapsed() { local ds=$$(( ($$2 - $$1) / 100 )); printf "%d.%ds" $$((ds / 10)) $$((ds % 10)); }; \
_restore_cur() { [ "$$is_tty" = "1" ] && printf "$$SHOW_CUR"; }; \
run_step_bar() { \
	local label="$$1"; shift; \
	local est_ms="$${EST_MS:-1500}"; \
	local log start_ms end_ms elapsed_ms elapsed rc=0; \
	log=$$(mktemp); \
	start_ms=$$(_now_ms); \
	local full="━━━━━━━━━━━━━━━━━━━━" blank="────────────────────"; \
	if [ "$$is_tty" = "1" ]; then \
		trap '_restore_cur; rm -f "$$log"' EXIT INT TERM; \
		printf "$$HIDE_CUR"; \
		( "$$@" ) >"$$log" 2>&1 & \
		local pid=$$!; \
		local frames=(⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏); \
		local f=0; \
		while kill -0 "$$pid" 2>/dev/null; do \
			end_ms=$$(_now_ms); \
			elapsed_ms=$$(( end_ms - start_ms )); \
			[ "$$elapsed_ms" -lt 0 ] && elapsed_ms=0; \
			elapsed=$$(_fmt_elapsed "$$start_ms" "$$end_ms"); \
			local pct=$$(( 95 * elapsed_ms / (elapsed_ms + est_ms) )); \
			local filled=$$(( pct * 20 / 100 )); \
			local empty=$$(( 20 - filled )); \
			local bar_done="$${full:0:filled}" bar_rest="$${blank:0:empty}"; \
			if [ "$$empty" -gt 0 ] && [ "$$filled" -gt 0 ]; then \
				bar_done="$${full:0:filled-1}╸"; \
			fi; \
			local color="$$RED"; \
			if [ "$$pct" -ge 66 ]; then color="$$CYAN"; \
			elif [ "$$pct" -ge 33 ]; then color="$$YELLOW"; fi; \
			printf "$${RESET_LINE}  $${color}%s$${NC}  %-22s $${color}%s$${NC}$${DIM}%s$${NC} $${color}%3d%%$${NC} $${DIM}%6s$${NC}" \
				"$${frames[f]}" "$$label" "$$bar_done" "$$bar_rest" "$$pct" "$$elapsed"; \
			f=$$(( (f + 1) % 10 )); \
			sleep 0.08; \
		done; \
		wait "$$pid" || rc=$$?; \
		_restore_cur; \
		trap - EXIT INT TERM; \
	else \
		( "$$@" ) >"$$log" 2>&1 || rc=$$?; \
	fi; \
	end_ms=$$(_now_ms); \
	elapsed=$$(_fmt_elapsed "$$start_ms" "$$end_ms"); \
	if [ "$$rc" -eq 0 ]; then \
		if [ "$$is_tty" = "1" ]; then \
			printf "$${RESET_LINE}  $${GREEN}✔$${NC}  %-22s $${GREEN}%s$${NC} $${GREEN}100%%$${NC} $${DIM}%6s$${NC}\n" \
				"$$label" "$$full" "$$elapsed"; \
		else \
			printf "  ✔  %-22s 100%% %6s\n" "$$label" "$$elapsed"; \
		fi; \
		rm -f "$$log"; \
	else \
		if [ "$$is_tty" = "1" ]; then \
			printf "$${RESET_LINE}  $${RED}✖$${NC}  %-22s $${RED}%s$${NC} $${RED}FAIL$${NC} $${DIM}%6s$${NC}\n" \
				"$$label" "$$blank" "$$elapsed"; \
		else \
			printf "  ✖  %-22s FAIL %6s\n" "$$label" "$$elapsed"; \
		fi; \
		printf "$${DIM}--- error output ---$${NC}\n"; \
		cat "$$log"; \
		printf "$${DIM}--------------------$${NC}\n"; \
		rm -f "$$log"; \
		return "$$rc"; \
	fi; \
}; \
draw_bar() { \
	local cur=$$1 total=$$2 label="$$3" start_ms="$${4:-}" extra="$${5:-}"; \
	local width=20; \
	[ "$$total" -le 0 ] && total=1; \
	local pct=$$(( cur * 100 / total )); \
	local filled=$$(( cur * width / total )); \
	local empty=$$(( width - filled )); \
	local full="━━━━━━━━━━━━━━━━━━━━" blank="────────────────────"; \
	local bar_done="$${full:0:filled}" bar_rest="$${blank:0:empty}"; \
	if [ "$$empty" -gt 0 ] && [ "$$filled" -gt 0 ]; then \
		bar_done="$${full:0:filled-1}╸"; \
	fi; \
	local frames=(⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏); \
	local color icon="$${frames[cur % 10]}"; \
	if [ "$$pct" -ge 100 ]; then \
		color="$$GREEN"; icon="✔"; \
	elif [ "$$pct" -ge 66 ]; then \
		color="$$CYAN"; \
	elif [ "$$pct" -ge 33 ]; then \
		color="$$YELLOW"; \
	else \
		color="$$RED"; \
	fi; \
	local elapsed=""; \
	if [ -n "$$start_ms" ]; then \
		elapsed=$$(_fmt_elapsed "$$start_ms" "$$(_now_ms)"); \
	fi; \
	if [ "$$is_tty" = "1" ]; then \
		printf "$${RESET_LINE}  $${color}%s$${NC}  %-22s $${color}%s$${NC}$${DIM}%s$${NC} $${color}%3d%%$${NC} $${DIM}%6s %s$${NC}" \
			"$$icon" "$$label" "$$bar_done" "$$bar_rest" "$$pct" "$$elapsed" "$$extra"; \
	elif [ "$$cur" -ge "$$total" ]; then \
		printf "  %s  %-22s %3d%% %6s %s\n" "$$icon" "$$label" "$$pct" "$$elapsed" "$$extra"; \
	fi; \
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
	EST_MS=6000 run_step_bar "Docker backend"   bash -c 'cd musicroom-backend && docker compose up -d --build'; \
	run_step_bar "API health check" bash -c 'for _ in $$(seq 1 60); do curl -sf http://localhost:8080/health >/dev/null 2>&1 && exit 0; sleep 1; done; echo "API did not become healthy within 60s"; (cd musicroom-backend && docker compose logs --tail=30 app) || true; exit 1'; \
	run_step_bar "Seed demo data"   $(M) seed; \
	if [ -d musicroom-app/node_modules ]; then \
		t0=$$(_now_ms); draw_bar 1 1 "App dependencies" "$$t0" "(cached)"; [ "$$is_tty" = "1" ] && printf "\n" || true; \
	else \
		EST_MS=8000 run_step_bar "App dependencies" npm --prefix musicroom-app install --no-audit --no-fund; \
	fi; \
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
	@$(UI_HELPERS) \
	run_step_bar "Stop containers" $(M) down

docker-down: down

deps: ## Install backend (Go) and app (npm) dependencies
	@$(UI_HELPERS) \
	run_step_bar "Go modules"       $(M) deps; \
	run_step_bar "App npm packages" npm --prefix musicroom-app install --no-audit --no-fund

seed: ## Load demo dataset into running backend
	@$(UI_HELPERS) \
	run_step_bar "Seed demo data" $(M) seed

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
	run_step_bar "Stop containers" bash -c 'cd musicroom-backend && docker compose down --remove-orphans || true'; \
	t0=$$(_now_ms); \
	targets=(musicroom-backend/bin musicroom-app/.expo musicroom-app/dist musicroom-app/web-build); \
	[ "$$is_tty" = "1" ] && trap '_restore_cur' EXIT INT TERM && printf "$$HIDE_CUR"; \
	count=0; total=$${#targets[@]}; \
	for p in "$${targets[@]}"; do \
		rm -rf "$$p"; \
		count=$$((count + 1)); \
		draw_bar "$$count" "$$total" "Clean build & caches" "$$t0" "($$count/$$total)"; \
	done; \
	_restore_cur; \
	[ "$$is_tty" = "1" ] && printf "\n" || true

fclean: ## Full reset: containers, DB volume, image, node_modules, .tools/
	@$(UI_HELPERS) \
	run_step_bar "Wipe Docker & pgdata" bash -c 'cd musicroom-backend && docker compose down -v --remove-orphans --rmi local || true'; \
	run_step_bar "Remove build & caches" rm -rf musicroom-backend/bin musicroom-app/.expo musicroom-app/dist musicroom-app/web-build; \
	run_step_bar "Remove node_modules"   rm -rf musicroom-app/node_modules; \
	run_step_bar "Remove .tools/"        rm -rf .tools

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
