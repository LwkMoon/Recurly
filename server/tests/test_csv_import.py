from recurly import csv_import

STATEMENT = """Date,Description,Amount
2026-03-04,NETFLIX.COM 866-579-7172 CA,-15.99
2026-04-04,NETFLIX.COM 866-579-7172 CA,-15.99
2026-05-04,NETFLIX.COM 866-579-7172 CA,-15.99
2026-06-04,NETFLIX.COM 866-579-7172 CA,-15.99
2026-04-11,WHOLE FOODS #123,-54.20
2026-05-02,WHOLE FOODS #456,-31.10
2026-03-15,DOMAIN REGISTRAR ANNUAL,-14.00
2027-03-15,DOMAIN REGISTRAR ANNUAL,-14.00
2026-04-01,SALARY,2500.00
"""


def test_finds_recurring_charges_and_ignores_the_rest():
    result = csv_import.analyze(STATEMENT)
    names = {c["name"]: c for c in result["candidates"]}
    assert set(names) == {"Netflix", "Domain Registrar"}
    assert names["Netflix"]["interval_unit"] == "month" and names["Netflix"]["price"] == 15.99
    assert names["Netflix"]["confidence"] == "high"
    assert names["Domain Registrar"]["interval_unit"] == "year"


def test_reads_positive_charge_exports_and_other_delimiters():
    text = "Posted;Merchant;Debit\n01/03/2026;Spotify AB;11,99\n01/04/2026;Spotify AB;11,99\n01/05/2026;Spotify AB;11,99\n"
    result = csv_import.analyze(text)
    assert result["candidates"][0]["price"] == 11.99
