.PHONY: help deps up docker-up down docker-down seed web test test-backend test-integration e2e test-app clean fclean re

.DEFAULT_GOAL := help

help: ## Show available root commands
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-18s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

deps: ## Install backend (Go) and app (npm) dependencies
	$(MAKE) -C musicroom-backend deps
	npm --prefix musicroom-app install

up: ## Start backend stack (PostgreSQL, API, MailHog, Adminer)
	$(MAKE) -C musicroom-backend up

docker-up: up ## Alias for up

down: ## Stop backend containers (preserves database data)
	$(MAKE) -C musicroom-backend down

docker-down: down ## Alias for down

seed: ## Load demo dataset into running backend
	$(MAKE) -C musicroom-backend seed

web: ## Start Expo Responsive Web client on http://localhost:8081
	npm --prefix musicroom-app run web

test: test-backend test-app ## Run backend unit tests and app Jest tests

test-backend: ## Run Go unit tests
	$(MAKE) -C musicroom-backend test

test-integration: ## Run backend DB integration tests (stack must be up)
	$(MAKE) -C musicroom-backend test-integration

e2e: ## Run backend E2E suite against the running stack
	$(MAKE) -C musicroom-backend e2e

test-app: ## Run Expo app Jest test suite
	npm --prefix musicroom-app test -- --watchAll=false

clean: ## Stop containers and clean backend bin/ + app caches (.expo, dist, web-build)
	$(MAKE) -C musicroom-backend clean
	rm -rf musicroom-app/.expo musicroom-app/dist musicroom-app/web-build

fclean: ## Full reset: wipe containers, DB volume, local image, app node_modules, and .tools/ (preserves .env)
	$(MAKE) -C musicroom-backend fclean
	rm -rf musicroom-app/.expo musicroom-app/dist musicroom-app/web-build musicroom-app/node_modules .tools

re: ## Run fclean followed by up for a fresh rebuild
	$(MAKE) fclean
	$(MAKE) up
