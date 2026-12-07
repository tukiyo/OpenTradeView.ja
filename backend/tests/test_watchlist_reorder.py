"""自选列表分组归类与手动排序持久化单测。"""

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app


def test_watchlist_custom_group_category_and_reorder_persistence(tmp_path: Path):
    db_file = str(tmp_path / "watchlist_reorder.db")
    app = create_app(db_path=db_file, enable_background_tasks=False)

    with TestClient(app) as client:
        # 1. 创建自定义分组并向该分组新增标的不指定 category
        grp_resp = client.post("/api/watchlist/groups", json={"name": "我的自选组"})
        assert grp_resp.status_code == 200
        grp_id = grp_resp.json()["id"]

        add1 = client.post(
            "/api/watchlist",
            json={"symbol": "RKLB", "name": "Rocket Lab", "category": "自选", "group_id": grp_id},
        )
        assert add1.status_code == 200
        assert add1.json()["category"] == "我的自选组"
        assert add1.json()["group_id"] == grp_id

        add2 = client.post(
            "/api/watchlist",
            json={"symbol": "PLTR", "name": "Palantir", "category": "自选", "group_id": grp_id},
        )
        assert add2.status_code == 200
        assert add2.json()["category"] == "我的自选组"

        # 2. 调换整个自选列表的顺序（将 PLTR 移到第一位，RKLB 放到第二位）
        all_items = client.get("/api/watchlist").json()
        symbols = [item["symbol"] for item in all_items if item["symbol"] not in {"PLTR", "RKLB"}]
        reordered = ["PLTR", "RKLB", *symbols]

        put_resp = client.put("/api/watchlist/reorder", json={"symbols": reordered})
        assert put_resp.status_code == 200
        assert put_resp.json()["updated"] == len(reordered)

        # 3. 再次拉取校验持久化顺序
        after_items = client.get("/api/watchlist").json()
        assert [item["symbol"] for item in after_items] == reordered
        assert after_items[0]["sort_order"] == 0
        assert after_items[1]["sort_order"] == 1

        # 4. 将默认分组的一个标的移入自定义分组，验证 category 同步更新为分组名
        patch_resp = client.patch("/api/watchlist/GC=F", json={"group_id": grp_id})
        assert patch_resp.status_code == 200
        assert patch_resp.json()["group_id"] == grp_id
        assert patch_resp.json()["category"] == "我的自选组"
