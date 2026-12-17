# Launcher startup performance

Measured in a Linux cloud environment using Bash and Python 3.12. Baseline: `4359000`. Twelve alternating old/new samples after one untimed warm-up; values are medians, with min–max in parentheses.

| Workload | Before | After | Speed ratio |
| --- | ---: | ---: | ---: |
| Resolve the same installed Python environment, including shell process startup | 409.0 ms (337.8–530.1) | 4.0 ms (3.4–5.8) | 102× |
| Invoke the desktop shell launcher while the same real server is already healthy, with browser opening stubbed | 45.3 ms (28.4–66.1) | 24.5 ms (18.5–28.9) | 1.85× |

The first test runs `source scripts/python-env.sh; resolve_tradingagents_ui_python` in a fresh Bash process using the same interpreter and dependencies. Baseline Streamlit 1.68.0 was available to that process solely so its obsolete import probe could succeed. The new fast path reads the project virtual environment's installed package metadata instead.

A separate fresh checkout started with no virtual environment, build output, or Streamlit. The launcher installed dependencies, built the frontend and served it in 32.8 seconds in that one run. Opening it a second time reused the same backend PID. No comparable old cold-start time is reported: the old launcher rejected a clean environment without Streamlit.

The native macOS wrapper no longer launches a hidden Terminal process or deliberately waits two seconds after readiness; Linux measurements do not measure macOS Finder/window launch latency. These figures do not represent TradingAgents research speed or a 100× end-to-end startup improvement.
