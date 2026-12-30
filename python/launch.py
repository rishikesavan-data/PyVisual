"""PyVisual runtime launcher.

Started by the Electron main process as:
    python -I -B -X utf8 -u launch.py

``-I`` (isolated mode) removes the script directory from ``sys.path``, so the
runtime package directory is inserted explicitly here and removed again by the
executor before any user code runs.
"""
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

from pyvisual_runtime.executor import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main(_HERE))
