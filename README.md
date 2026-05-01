# Python Options Scanner

A single-leg options scanner that uses Tradier when available and falls back to yfinance for free data. It evaluates option contracts by liquidity, regime alignment, and estimated expected value (EV).

## Features

- Fetches Tradier real-time quotes and option chains when a token is provided
- Falls back to `yfinance` when no `TRADIER_TOKEN` is available
- Filters contracts by spread, open interest, volume, and moneyness
- Computes a directional regime using historical price data
- Scores and ranks EV-positive options opportunities
- Exportable results via CSV

## Requirements

- Python 3
- `numpy`
- `pandas`
- `requests`
- `yfinance`

Install dependencies with:

```bash
python3 -m pip install -r requirements.txt
```

## Usage

From the `python-options-scanner` directory:

```bash
cd /Users/vaishnav/Projects/python-options-scanner
python3 elite-scanner.py --budget 2500 --scan_size 150 --top_n 15
```

If you have a Tradier token and want real-time quotes:

```bash
export TRADIER_TOKEN="YOUR_TOKEN"
python3 elite-scanner.py --budget 2500 --scan_size 150 --top_n 15
```

To see available options:

```bash
python3 elite-scanner.py -h
```

## Notes

- Without `TRADIER_TOKEN`, the scanner uses `yfinance`, which is not real-time.
- This tool is intended for research and analysis, not trading advice.
- Run during market hours for best option quote quality.
