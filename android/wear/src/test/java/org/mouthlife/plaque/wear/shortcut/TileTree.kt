package org.mouthlife.plaque.wear.shortcut

import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.LayoutElementBuilders

/** Every element of a tile layout, depth first, with what TalkBack and a tap would find on it. */
object TileTree {
    data class Node(
        val element: LayoutElementBuilders.LayoutElement,
        val text: String?,
        val imageId: String?,
        val clickable: ActionBuilders.Action?,
        val contentDescription: String?,
    )

    fun nodes(root: LayoutElementBuilders.LayoutElement): List<Node> {
        val out = mutableListOf<Node>()
        fun visit(e: LayoutElementBuilders.LayoutElement) {
            val (modifiers, children) = when (e) {
                is LayoutElementBuilders.Box -> e.modifiers to e.contents
                is LayoutElementBuilders.Column -> e.modifiers to e.contents
                is LayoutElementBuilders.Row -> e.modifiers to e.contents
                is LayoutElementBuilders.Text -> e.modifiers to emptyList()
                is LayoutElementBuilders.Image -> e.modifiers to emptyList()
                is LayoutElementBuilders.Spacer -> e.modifiers to emptyList()
                is LayoutElementBuilders.Arc -> null to e.contents.mapNotNull { (it as? LayoutElementBuilders.ArcAdapter)?.content }
                else -> null to emptyList()
            }
            out += Node(
                element = e,
                text = (e as? LayoutElementBuilders.Text)?.text?.value,
                imageId = (e as? LayoutElementBuilders.Image)?.resourceId?.value,
                clickable = modifiers?.clickable?.onClick,
                contentDescription = modifiers?.semantics?.contentDescription?.value,
            )
            children.forEach(::visit)
        }
        visit(root)
        return out
    }
}
