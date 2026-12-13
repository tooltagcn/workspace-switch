.PHONY: dev dev-devtools deploy tag

# 版本自增策略：patch（默认）| minor | major；也可用 make tag VERSION=1.2.3 指定版本
BUMP ?= patch
VERSION ?=
PACKAGE_DIRS = . packages/core packages/cli packages/desktop packages/templates
BUMP_VERSION_JS = const fs=require("fs");const dir=process.argv[1];const file=dir+"/package.json";const pkg=JSON.parse(fs.readFileSync(file,"utf8"));pkg.version=process.env.VERSION;fs.writeFileSync(file,JSON.stringify(pkg,null,2)+"\n");

dev:
	pnpm --filter @ws/core build && pnpm --filter @ws/desktop electron:dev

# 与 dev 相同，但启动时自动打开 DevTools
dev-devtools:
	WS_OPEN_DEVTOOLS=1 pnpm --filter @ws/core build && pnpm --filter @ws/desktop electron:dev

deploy:
	pnpm --filter @ws/core build && pnpm --filter @ws/desktop electron:build

# 递增版本号 -> 提交版本变更 -> 打 tag -> 推送 commit 与 tag（触发 CI 打包发布）
tag:
	@git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo "✗ 当前目录不是 git 仓库"; exit 1; }
	@if [ -n "$$(git status --porcelain)" ]; then echo "✗ 工作区存在未提交的改动，请先提交或 stash"; exit 1; fi
	@if [ -n "$(VERSION)" ]; then \
	  next="$(VERSION)"; \
	else \
	  latest=$$(git tag --list 'v*' --sort=-v:refname | head -n1); \
	  [ -n "$$latest" ] || latest="v0.0.0"; \
	  base=$${latest#v}; \
	  major=$$(echo "$$base" | cut -d. -f1); \
	  minor=$$(echo "$$base" | cut -d. -f2); \
	  patch=$$(echo "$$base" | cut -d. -f3); \
	  case "$(BUMP)" in \
	    major) major=$$((major + 1)); minor=0; patch=0 ;; \
	    minor) minor=$$((minor + 1)); patch=0 ;; \
	    patch) patch=$$((patch + 1)) ;; \
	    *) echo "✗ 未知 BUMP=$(BUMP)，可用 patch | minor | major"; exit 1 ;; \
	  esac; \
	  next="$$major.$$minor.$$patch"; \
	fi; \
	echo "→ 目标版本: v$$next"; \
	if git rev-parse -q --verify "refs/tags/v$$next" >/dev/null; then echo "✗ tag v$$next 已存在"; exit 1; fi; \
	for dir in $(PACKAGE_DIRS); do \
	  VERSION="$$next" node -e '$(BUMP_VERSION_JS)' "$$dir" || exit 1; \
	done; \
	git add --update && \
	git commit -m "chore(release): v$$next" && \
	git tag -a "v$$next" -m "v$$next" && \
	git push origin HEAD && \
	git push origin "v$$next" && \
	echo "✓ 已推送 v$${next}，CI 将自动打包并发布 Release"
