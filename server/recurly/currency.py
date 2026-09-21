"""Currencies and conversion.

No network calls, ever. Rates are units per 1 USD, stored per user, and edited
by hand in Settings. The defaults are rough placeholders, not market data.
"""
from __future__ import annotations

# code: (name, symbol)
CURRENCIES: dict[str, tuple[str, str]] = {
    "USD": ("US dollar", "$"),
    "EUR": ("Euro", "€"),
    "GBP": ("Pound sterling", "£"),
    "PKR": ("Pakistani rupee", "Rs "),
    "INR": ("Indian rupee", "₹"),
    "JPY": ("Japanese yen", "¥"),
    "CAD": ("Canadian dollar", "CA$"),
    "AUD": ("Australian dollar", "A$"),
    "NZD": ("New Zealand dollar", "NZ$"),
    "CHF": ("Swiss franc", "CHF "),
    "AED": ("UAE dirham", "AED "),
    "SAR": ("Saudi riyal", "SAR "),
    "SEK": ("Swedish krona", "SEK "),
    "NOK": ("Norwegian krone", "NOK "),
    "DKK": ("Danish krone", "DKK "),
    "PLN": ("Polish zloty", "PLN "),
    "TRY": ("Turkish lira", "TRY "),
    "BRL": ("Brazilian real", "R$"),
    "MXN": ("Mexican peso", "MX$"),
    "SGD": ("Singapore dollar", "S$"),
    "HKD": ("Hong Kong dollar", "HK$"),
    "CNY": ("Chinese yuan", "CN¥"),
    "KRW": ("South Korean won", "₩"),
    "ZAR": ("South African rand", "R"),
}

ZERO_DECIMAL = {"JPY", "KRW"}

DEFAULT_RATES: dict[str, float] = {
    "USD": 1.0, "EUR": 0.92, "GBP": 0.79, "PKR": 280.0, "INR": 84.0, "JPY": 150.0,
    "CAD": 1.37, "AUD": 1.52, "NZD": 1.65, "CHF": 0.88, "AED": 3.6725, "SAR": 3.75,
    "SEK": 10.5, "NOK": 10.7, "DKK": 6.9, "PLN": 3.9, "TRY": 34.0, "BRL": 5.5,
    "MXN": 18.5, "SGD": 1.34, "HKD": 7.8, "CNY": 7.2, "KRW": 1350.0, "ZAR": 18.2,
}


def merged_rates(overrides: dict | None) -> dict[str, float]:
    rates = dict(DEFAULT_RATES)
    for code, value in (overrides or {}).items():
        if code in rates and isinstance(value, (int, float)) and value > 0:
            rates[code] = float(value)
    return rates


def convert(amount: float, src: str, dst: str, rates: dict[str, float]) -> float:
    if src == dst:
        return amount
    return amount / rates.get(src, 1.0) * rates.get(dst, 1.0)


def money(amount: float, code: str) -> str:
    symbol = CURRENCIES.get(code, (code, f"{code} "))[1]
    decimals = 0 if code in ZERO_DECIMAL else 2
    return f"{symbol}{amount:,.{decimals}f}"
