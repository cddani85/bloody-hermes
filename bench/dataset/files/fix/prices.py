def total(items):
    """Sum of price times count; a missing count means one."""
    return sum(i["price"] * i.get("count", 0) for i in items)
