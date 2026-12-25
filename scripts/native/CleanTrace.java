import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.File;

/**
 * Removes from traced metadata what only exists on the JVM. Hibernate's ByteBuddy provider generates classes at run time;
 * registering it makes the native executable pick it up and fail to start (Spring disables it there on purpose).
 * Usage: java -cp jackson-databind.jar;jackson-core.jar;jackson-annotations.jar CleanTrace.java file...
 */
class CleanTrace {
    public static void main(String[] files) throws Exception {
        ObjectMapper m = new ObjectMapper();
        for (String f : files) {
            ObjectNode root = (ObjectNode) m.readTree(new File(f));
            int removed = 0;
            for (JsonNode section : root)
                if (section instanceof ArrayNode a)
                    for (int i = a.size() - 1; i >= 0; i--)
                        if (a.get(i).toString().matches("(?s).*(org[./]hibernate[./]bytecode|net[./]bytebuddy|HibernateProxy).*")) { a.remove(i); removed++; }
            m.writerWithDefaultPrettyPrinter().writeValue(new File(f), root);
            System.out.println(f + ": removed " + removed);
        }
    }
}
