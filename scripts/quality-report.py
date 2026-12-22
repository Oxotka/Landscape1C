"""Publish the quality checks for one GitHub Actions run."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit


def line_coverage(file):
    if not file.is_file():
        return None
    totals = {"LF": 0, "LH": 0}
    for line in file.read_text().splitlines():
        key, _, value = line.partition(":")
        if key in totals:
            totals[key] += int(value)
    if not totals["LF"]:
        return None
    return {
        "covered": totals["LH"],
        "total": totals["LF"],
        "percent": round(100 * totals["LH"] / totals["LF"], 2),
    }


def lighthouse_pages(directory):
    manifest = directory / "manifest.json"
    if not manifest.is_file():
        return []
    pages = []
    for entry in json.loads(manifest.read_text()):
        if not entry["isRepresentativeRun"]:
            continue
        report_file = Path(entry["jsonPath"]).name
        report = json.loads((directory / report_file).read_text())
        audits = report["audits"]
        refs = report["categories"]["accessibility"]["auditRefs"]
        pages.append({
            "path": urlsplit(entry["url"]).path,
            "scores": {name: round(score * 100) for name, score in entry["summary"].items()},
            "lcpMs": audits["largest-contentful-paint"].get("numericValue"),
            "accessibilityFindings": [
                {"id": ref["id"], "title": audits[ref["id"]]["title"]}
                for ref in refs
                if audits[ref["id"]].get("score") == 0
            ],
            "report": report_file,
        })
    return pages


def main():
    checks = {
        "gate": "Quality gate",
        "validate": "Project checks",
        "node_tests": "Node.js tests",
        "browser": "Browser regressions · Chromium",
        "dist_smoke": "Built site · WebKit",
        "sonar": "SonarQube Cloud",
        "lighthouse": "Lighthouse CI",
    }
    needs = json.loads(os.environ["QUALITY_NEEDS"])
    run = f'{os.environ["GITHUB_SERVER_URL"]}/{os.environ["GITHUB_REPOSITORY"]}/actions/runs/{os.environ["GITHUB_RUN_ID"]}'
    evidence = Path("quality-inputs")
    artifacts = {
        "node_tests": "node-coverage",
        "browser": "browser-coverage",
        "lighthouse": "lighthouse-reports",
        "report": "quality-report",
    }
    report = {
        "schemaVersion": 1,
        "runUrl": run,
        "runAttempt": int(os.environ["GITHUB_RUN_ATTEMPT"]),
        "sha": os.environ["GITHUB_SHA"],
        "checks": {key: needs[key]["result"] for key in checks},
        "lineCoverage": {
            key: line_coverage(evidence / artifacts[key] / "lcov.info")
            for key in ("node_tests", "browser")
        },
        "lighthouse": lighthouse_pages(evidence / artifacts["lighthouse"]),
        "artifacts": artifacts,
    }
    Path("quality-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")

    summary = [
        "## Отчёт о качестве", "",
        f'Коммит `{report["sha"]}`, попытка {report["runAttempt"]}.',
        "", "| Проверка | Статус | Покрытие строк |", "| --- | --- | ---: |",
    ]
    for key, label in checks.items():
        coverage = report["lineCoverage"].get(key)
        lines = f'{coverage["percent"]}% ({coverage["covered"]}/{coverage["total"]})' if coverage else "—"
        summary.append(f'| {label} | {report["checks"][key]} | {lines} |')
    if report["lighthouse"]:
        summary.extend([
            "", "### Lighthouse · мобильный профиль", "",
            "| Страница | Скорость | Доступность | Лучшие практики | SEO | LCP |",
            "| --- | ---: | ---: | ---: | ---: | ---: |",
        ])
        for page in report["lighthouse"]:
            scores = page["scores"]
            lcp = f'{page["lcpMs"] / 1000:.2f} с' if page["lcpMs"] is not None else "—"
            summary.append(
                f'| `{page["path"]}` | {scores["performance"]} | {scores["accessibility"]} | '
                f'{scores["best-practices"]} | {scores["seo"]} | {lcp} |'
            )
        summary.append("")
        for page in report["lighthouse"]:
            if page["accessibilityFindings"]:
                findings = ", ".join(f'`{finding["id"]}`' for finding in page["accessibilityFindings"])
                summary.append(f'- `{page["path"]}` — {findings}')
    summary.extend(["", f'[Артефакты прогона]({run}#artifacts) · JSON для агентов — `quality-report`.'])
    with Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a") as github_summary:
        github_summary.write("\n".join(summary) + "\n")


if __name__ == "__main__":
    main()
