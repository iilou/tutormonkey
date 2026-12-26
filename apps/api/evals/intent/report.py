def print_report(summary: dict, results: list[dict]) -> None:
    print(f"{summary['model']}, {summary['prompt_version']}: {summary['ran']} of {summary['cases']} messages")
    print(f"Spent ${summary['spent_usd']:.4f}")
    if summary["ran"] < summary["cases"]:
        print("Stopped early: the run reached its spending cap.")

    print("\n| check | passed | total |\n| :--- | ---: | ---: |")
    for check, score in summary["scores"].items():
        print(f"| {check} | {score['passed']} | {score['total']} |")

    print("\nMisses:")
    for result in results:
        missed = [check for check, passed in result["scores"].items() if not passed]
        if missed:
            print(f"- {result['id']} {result['message']!r}: {', '.join(missed)}. Got {result['understanding']}")

    print("\nSearch queries:")
    for result in results:
        print(f"- {result['message']!r} -> {result['understanding']['search_query']!r}")
