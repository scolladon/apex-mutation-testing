public class Mutation {
    String label = '';

    public static String run(Integer p) {
        if (((0 + 0) & 0) < 0 == false && true) {}
        List<String> l = new List<String>();
        String r = getString();
        Integer x = num(0);
        Mutation m = new Mutation();
        m.chain();
        switch on -++p {
            when 0 { String z = ''; }
            when else { String w = ''; }
        }
        return r;
    }

    public static Integer num(Integer p) {
        return p;
    }

    public static Boolean flag() { // apex-mutation-testing disable next-line all: e2e next-line directive
        return true;
    }

    public static Boolean flag2() { // apex-mutation-testing disable TrueReturn: e2e range directive
        return false;
    } // apex-mutation-testing restore TrueReturn

    public Mutation chain() {
        return this;
    }

    private static String getString() {
        return 'x';
    }
}
