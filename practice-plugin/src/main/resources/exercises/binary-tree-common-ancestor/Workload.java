package com.jinloes.practice;

final class Workload {
    static final String UNIT = "call";
    static final int[] SIZES = {2048, 4096, 8192, 16384, 32768};

    private Workload() {}

    static Object prepare(int size) {
        Solution.TreeNode root = build(0, size - 1);
        Solution.TreeNode leftmost = root;
        while (leftmost.left != null) leftmost = leftmost.left;
        Solution.TreeNode rightmost = root;
        while (rightmost.right != null) rightmost = rightmost.right;
        return new Object[]{root, leftmost, rightmost};
    }

    /** Mixed-depth deterministic tree so leaves do not all share one depth and hit JIT recursion-inlining parity cliffs. */
    private static Solution.TreeNode build(int low, int high) {
        if (low > high) return null;
        int span = high - low + 1;
        int mid = low + (int) (((long) (low * 31 + high * 17 + 7) * 2654435761L >>> 8) % span);
        return new Solution.TreeNode(mid, build(low, mid - 1), build(mid + 1, high));
    }

    static void run(Object st) {
        Object[] d = (Object[]) st;
        Solution.TreeNode root = (Solution.TreeNode) d[0];
        Solution.TreeNode a = (Solution.TreeNode) d[1];
        Solution.TreeNode b = (Solution.TreeNode) d[2];
        for (int rep = 0; rep < 16; rep++) {
            if (Solution.lowestCommonAncestor(root, a, b) == null) {
                throw new IllegalStateException();
            }
        }
    }

    static int units(int size) {
        return 1;
    }
}
