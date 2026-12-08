import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

// Draws the launcher icon (same design as public/icon.svg) at every Android density.
// usage: java IconGen.java <res dir>
public class IconGen {
  public static void main(String[] a) throws Exception {
    String[][] sizes = { { "mdpi", "48" }, { "hdpi", "72" }, { "xhdpi", "96" }, { "xxhdpi", "144" }, { "xxxhdpi", "192" } };
    for (String[] s : sizes) {
      int n = Integer.parseInt(s[1]);
      BufferedImage img = new BufferedImage(n, n, BufferedImage.TYPE_INT_ARGB);
      Graphics2D g = img.createGraphics();
      g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
      g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
      g.scale(n / 64.0, n / 64.0);
      g.setColor(new Color(0x05060d));
      g.fill(new RoundRectangle2D.Double(0, 0, 64, 64, 24, 24));
      Color top = new Color(0x2ef6ff), bot = new Color(0xff3df2);
      Path2D hex = new Path2D.Double();
      double[][] pts = { { 32, 6 }, { 54, 19 }, { 54, 45 }, { 32, 58 }, { 10, 45 }, { 10, 19 } };
      hex.moveTo(pts[0][0], pts[0][1]);
      for (int i = 1; i < pts.length; i++) hex.lineTo(pts[i][0], pts[i][1]);
      hex.closePath();
      g.setPaint(new GradientPaint(0, 6, top, 0, 58, bot));
      g.setStroke(new BasicStroke(4f, BasicStroke.CAP_BUTT, BasicStroke.JOIN_MITER));
      g.draw(hex);
      Path2D i = new Path2D.Double();
      i.moveTo(24, 20); i.lineTo(40, 20); i.lineTo(40, 26); i.lineTo(35, 26); i.lineTo(35, 38); i.lineTo(40, 38);
      i.lineTo(40, 44); i.lineTo(24, 44); i.lineTo(24, 38); i.lineTo(29, 38); i.lineTo(29, 26); i.lineTo(24, 26); i.closePath();
      g.setPaint(new GradientPaint(0, 20, top, 0, 44, bot));
      g.fill(i);
      g.dispose();
      File dir = new File(a[0], "mipmap-" + s[0]);
      dir.mkdirs();
      ImageIO.write(img, "png", new File(dir, "ic_launcher.png"));
    }
  }
}
