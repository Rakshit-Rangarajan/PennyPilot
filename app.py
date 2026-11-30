import csv
import io
import os
import re
import secrets
import time
from contextvars import ContextVar
import sqlite3
from collections import Counter
from contextlib import contextmanager
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StringConstraints, ValidationError

app = FastAPI(title="PennyPilot")
folder = Path(os.getenv("PENNYPILOT_DATA", "data"))
folder.mkdir(parents=True, exist_ok=True)
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Money = Annotated[Decimal, Field(decimal_places=2, gt=0, le=10000000000)]


demo = os.getenv("PENNYPILOT_DEMO") == "1"
ledger_path = ContextVar("ledger_path", default=folder / "ledger.sqlite3")


@contextmanager
def database():
    db = sqlite3.connect(ledger_path.get())
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize():
    with database() as db:
        db.executescript("""
      CREATE TABLE IF NOT EXISTS conversions(kind TEXT, record_id INTEGER, currency TEXT, original TEXT, rate TEXT, PRIMARY KEY(kind,record_id));
      CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,kind TEXT,opening INTEGER);
      CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY,account INTEGER REFERENCES accounts(id),target INTEGER REFERENCES accounts(id),
        day TEXT,kind TEXT,merchant TEXT,category TEXT,amount INTEGER CHECK(amount>0));
      CREATE TABLE IF NOT EXISTS budgets(month TEXT,category TEXT COLLATE NOCASE,amount INTEGER,PRIMARY KEY(month,category));
    """)


if not demo:
    initialize()
else:
    for existing in folder.glob("*.sqlite3"):
        if re.fullmatch(r"[0-9a-f]{48}", existing.stem):
            token = ledger_path.set(existing)
            try:
                initialize()
            finally:
                ledger_path.reset(token)


def seed_demo():
    today = date.today()
    with database() as db:
        db.executemany("INSERT INTO accounts(name,kind,opening) VALUES(?,?,?)",
                       [("Everyday bank","Bank",1800000),("Wallet","Cash",120000)])
        for offset in range(6):
            period = today.year * 12 + today.month - 1 - offset
            first = date(period // 12, period % 12 + 1, 1)
            for day, kind, name, category, paise in [
                (1,"Income","Monthly salary","Salary",6000000),
                (2,"Expense","Apartment rent","Housing",2000000),
                (5,"Expense","Neighbourhood market","Groceries",280000 + offset * 10000),
                (9,"Expense","Metro pass","Transport",110000),
            ]:
                when = first.replace(day=min(day, today.day) if offset == 0 else day)
                db.execute("INSERT INTO entries(account,day,kind,merchant,category,amount) VALUES(1,?,?,?,?,?)",
                           (when.isoformat(),kind,name,category,paise))
        db.execute("INSERT INTO budgets VALUES(?,?,?)",(today.isoformat()[:7],"Groceries",600000))


@app.middleware("http")
async def demo_workspace(request: Request, call_next):
    if not demo or not request.url.path.startswith("/api/") or request.url.path == "/api/health":
        return await call_next(request)
    key = request.cookies.get("penny_workspace","")
    valid = re.fullmatch(r"[0-9a-f]{48}",key) and (folder / (key+".sqlite3")).is_file()
    if not valid and request.url.path != "/api/ledger":
        return JSONResponse({"detail":"Reload to open your demo ledger."},status_code=401)
    if not valid:
        active = 0
        for path in folder.glob("*.sqlite3"):
            if not re.fullmatch(r"[0-9a-f]{48}",path.stem):
                continue
            if path.stat().st_mtime < time.time()-86400:
                path.unlink(missing_ok=True)
            else:
                active += 1
        if active >= 400:
            return JSONResponse({"detail":"Demo capacity reached."},status_code=503)
        key = secrets.token_hex(24)
    token = ledger_path.set(folder / (key+".sqlite3"))
    try:
        if not valid:
            initialize()
            seed_demo()
        response = await call_next(request)
        if not valid:
            response.set_cookie("penny_workspace",key,max_age=86400,httponly=True,
                                secure=bool(os.getenv("RENDER")),samesite="strict")
        response.headers["Cache-Control"]="private, no-store"
        return response
    finally:
        ledger_path.reset(token)


@app.get("/api/health")
def health():
    return {"status":"ok"}


class Account(BaseModel):
    name: Name
    kind: Literal["Bank", "Cash", "Credit card"]
    opening: Annotated[Decimal, Field(decimal_places=2, ge=-10000000000, le=10000000000)] = 0


class ConvertedAmount(BaseModel):
    currency: Literal["INR","USD","EUR","GBP","CAD","AUD","SGD","AED","LKR"] = "INR"
    rate: Annotated[Decimal, Field(gt=0, le=100000, decimal_places=6)] | None = None

    def in_paise(self):
        if self.currency != "INR" and self.rate is None:
            raise HTTPException(422, "Enter the exchange rate for this currency.")
        if self.currency == "INR" and self.rate not in (None, Decimal(1)):
            raise HTTPException(422, "INR uses an exchange rate of 1.")
        paise = int((self.amount * (self.rate or Decimal(1)) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
        if not 0 < paise <= 1000000000000:
            raise HTTPException(422, "Converted amount is outside the supported range.")
        return paise

    def save_conversion(self, db, kind, record_id):
        if self.currency == "INR":
            return
        db.execute("INSERT INTO conversions VALUES(?,?,?,?,?)",
                   (kind, record_id, self.currency, str(self.amount), str(self.rate)))


class Entry(ConvertedAmount):
    account: int
    target: int | None = None
    day: date
    kind: Literal["Income", "Expense", "Transfer"]
    merchant: Name
    category: Name
    amount: Money


class Budget(BaseModel):
    month: Annotated[str, Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]
    category: Name
    amount: Money


@app.get("/api/ledger")
def ledger():
    with database() as db:
        db.execute("BEGIN")
        return {"demo":demo, "conversions":[dict(r) for r in db.execute("SELECT * FROM conversions")], **{table: [dict(row) for row in db.execute("SELECT * FROM " + table + order)]
                for table, order in [("accounts", " ORDER BY name"), ("entries", " ORDER BY day DESC,id DESC"), ("budgets", " ORDER BY category")]}}


@app.post("/api/accounts")
def account(item: Account):
    with database() as db:
        try:
            db.execute("INSERT INTO accounts(name,kind,opening) VALUES(?,?,?)", (item.name,item.kind,int(item.opening*100)))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Account name already exists.")
    return {"ok": True}


def values(db, item):
    if (item.kind == "Transfer") != (item.target is not None) or item.account == item.target:
        raise HTTPException(422, "Choose two different accounts for a transfer.")
    for key in (item.account,item.target):
        if key is not None and not db.execute("SELECT id FROM accounts WHERE id=?", (key,)).fetchone():
            raise HTTPException(422, "Unknown account.")
    return (item.account,item.target,item.day.isoformat(),item.kind,item.merchant,item.category,item.in_paise())


insert = "INSERT INTO entries(account,target,day,kind,merchant,category,amount) VALUES(?,?,?,?,?,?,?)"


@app.post("/api/entries")
def add(item: Entry):
    with database() as db:
        cursor = db.execute(insert, values(db,item))
        item.save_conversion(db, "entry", cursor.lastrowid)
    return {"ok": True}


@app.post("/api/budgets")
def budget(item: Budget):
    with database() as db:
        db.execute("INSERT INTO budgets VALUES(?,?,?) ON CONFLICT(month,category) DO UPDATE SET amount=excluded.amount",
                   (item.month,item.category,int(item.amount*100)))
    return {"ok": True}


class Statement(BaseModel):
    account: int
    content: Annotated[str, Field(max_length=1000000)]
    day: Name
    merchant: Name
    amount: Name
    category: str = ""
    commit: bool = False


@app.post("/api/statement")
def statement(item: Statement):
    reader = csv.DictReader(io.StringIO(item.content.lstrip("\ufeff")), strict=True)
    result = []
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        known = Counter(tuple(row) for row in db.execute("SELECT account,day,kind,merchant,amount FROM entries WHERE account=?", (item.account,)))
        try:
            headers = reader.fieldnames or []
            required = [item.day,item.merchant,item.amount] + ([item.category] if item.category else [])
            if len(set(headers)) != len(headers) or len(set(required)) != len(required) or any(key not in headers for key in required):
                raise ValueError
            for row in reader:
                amount = Decimal(row[item.amount])
                entry = Entry(account=item.account,day=row[item.day],merchant=row[item.merchant],amount=abs(amount),
                              kind="Expense" if amount<0 else "Income",category=row[item.category] if item.category else "Uncategorised")
                entry_values = values(db,entry)
                key = (item.account,entry.day.isoformat(),entry.kind,entry.merchant,entry_values[-1])
                duplicate = known[key] > 0
                if duplicate:
                    known[key] -= 1
                elif item.commit:
                    db.execute(insert,entry_values)
                result.append({"day":entry.day,"merchant":entry.merchant,"amount":str(amount),"duplicate":duplicate})
        except (ValueError, ArithmeticError, KeyError, TypeError, csv.Error, ValidationError):
            raise HTTPException(422,f"Check the mapped columns, signed amounts and ISO dates near CSV line {reader.line_num}.")
    return result


if Path("frontend/dist").is_dir():
    app.mount("/", StaticFiles(directory="frontend/dist", html=True), name="frontend")
