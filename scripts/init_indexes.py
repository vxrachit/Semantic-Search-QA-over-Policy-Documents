import argparse

from app.vectorstore import HybridSearch, SearchUnavailable


def main():
    parser = argparse.ArgumentParser(description="Initialize the ChatQA search indexes.")
    parser.parse_args()
    store = HybridSearch()
    try:
        store.initialize()
    except SearchUnavailable as exc:
        parser.exit(1, f"Index initialization failed: {exc}\n")
    finally:
        store.close()
    print("Search indexes initialized. Check /ready for load status.")


if __name__ == "__main__":
    main()
